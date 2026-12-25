/*
 * security.js - logins, roles, audit log and rate limits for server.js (live mode only).
 * Built-in Node modules only. Everything is stored in DATA_DIR:
 *   users.json     staff accounts (passwords stored only as scrypt hashes)
 *   audit.log      one JSON line per action: who, when, what (append-only)
 *   settings.json  retention period
 * Sessions live in memory: staff log in again after a redeploy, and sessions end after 12 hours.
 */
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

// ---------- roles ----------
// read: see candidates and files | create: add candidates | update: change any candidate field (stage = decision)
// feedback: save AI results and notes only | verify: mark CV claims as verified | delete: delete candidates
// users: manage staff accounts | audit: read the audit log | retention: set the retention period
const ROLES = {
  "HR Administrator": ["read", "create", "update", "feedback", "verify", "delete", "users", "audit", "retention"],
  "HR Executive": ["read", "create", "update", "feedback", "verify"],
  "Academic Coordinator": ["read", "feedback"],
  "Principal / Management": ["read", "update", "feedback", "audit"],
};

const SESSION_HOURS = 12;
const MIN_PASSWORD = 10;

module.exports = function security(DATA_DIR) {
  const USERS = path.join(DATA_DIR, "users.json");
  const AUDIT = path.join(DATA_DIR, "audit.log");
  const SETTINGS = path.join(DATA_DIR, "settings.json");

  const readJson = (file, fallback) => { try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return fallback; } };
  const writeJson = (file, value) => { const tmp = file + ".tmp"; fs.writeFileSync(tmp, JSON.stringify(value, null, 1), { mode: 0o600 }); fs.renameSync(tmp, file); };

  // ---------- users ----------
  const users = () => readJson(USERS, []);
  const saveUsers = (list) => writeJson(USERS, list);
  const publicUser = (u) => ({ id: u.id, name: u.name, username: u.username, role: u.role, active: u.active !== false, createdAt: u.createdAt, lastLogin: u.lastLogin || null, permissions: ROLES[u.role] || [] });

  function hashPassword(password) {
    const salt = crypto.randomBytes(16).toString("hex");
    const hash = crypto.scryptSync(String(password), salt, 64).toString("hex");
    return { salt, hash };
  }
  function checkPassword(u, password) {
    if (!u || !u.salt || !u.hash) {
      crypto.scryptSync(String(password), "x".repeat(32), 64); // same time either way
      return false;
    }
    const a = crypto.scryptSync(String(password), u.salt, 64);
    const b = Buffer.from(u.hash, "hex");
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
  function validate({ name, username, role, password }, { needPassword }) {
    if (name !== undefined && !String(name).trim()) return "Name is required.";
    if (username !== undefined && !/^[a-z0-9._-]{3,40}$/.test(String(username))) return "Username: 3–40 lowercase letters, numbers, dots, dashes or underscores.";
    if (role !== undefined && !ROLES[role]) return "Unknown role.";
    if ((needPassword || password !== undefined) && String(password || "").length < MIN_PASSWORD) return `Password must be at least ${MIN_PASSWORD} characters.`;
    return null;
  }
  function createUser({ name, username, role, password }) {
    const err = validate({ name, username, role, password }, { needPassword: true });
    if (err) throw Object.assign(new Error(err), { status: 400 });
    const list = users();
    if (list.some((u) => u.username === username)) throw Object.assign(new Error("That username is taken."), { status: 400 });
    const u = { id: crypto.randomUUID(), name: String(name).trim().slice(0, 100), username, role, active: true, createdAt: new Date().toISOString(), ...hashPassword(password) };
    list.push(u);
    saveUsers(list);
    return publicUser(u);
  }
  function updateUser(id, patch) {
    const err = validate({ name: patch.name, role: patch.role, password: patch.password }, { needPassword: false });
    if (err) throw Object.assign(new Error(err), { status: 400 });
    const list = users();
    const u = list.find((x) => x.id === id);
    if (!u) throw Object.assign(new Error("User not found."), { status: 404 });
    const before = publicUser(u);
    if (patch.name !== undefined) u.name = String(patch.name).trim().slice(0, 100);
    if (patch.role !== undefined) u.role = patch.role;
    if (patch.active !== undefined) u.active = Boolean(patch.active);
    if (patch.password !== undefined) Object.assign(u, hashPassword(patch.password));
    // Never leave the school without an active HR Administrator.
    if (!list.some((x) => x.active !== false && x.role === "HR Administrator")) throw Object.assign(new Error("There must always be at least one active HR Administrator."), { status: 400 });
    saveUsers(list);
    if (patch.role !== undefined || patch.active === false || patch.password !== undefined) endSessionsFor(u.id); // log them out everywhere
    return { before, after: publicUser(u) };
  }

  // ---------- sessions (cookie "sid", HttpOnly, SameSite=Strict) ----------
  const sessions = new Map(); // token -> { userId, expires }
  function startSession(userId) {
    const token = crypto.randomBytes(32).toString("base64url");
    sessions.set(token, { userId, expires: Date.now() + SESSION_HOURS * 3600e3 });
    return token;
  }
  function endSessionsFor(userId) { for (const [t, s] of sessions) if (s.userId === userId) sessions.delete(t); }
  const cookieToken = (req) => (String(req.headers.cookie || "").match(/(?:^|;\s*)sid=([\w-]+)/) || [])[1];
  function sessionCookie(req, token, maxAgeSeconds) {
    const secure = String(req.headers["x-forwarded-proto"] || "").includes("https") ? "; Secure" : "";
    return `sid=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAgeSeconds}${secure}`;
  }
  function currentUser(req) {
    const t = cookieToken(req);
    const s = t && sessions.get(t);
    if (!s) return null;
    if (s.expires < Date.now()) { sessions.delete(t); return null; }
    const u = users().find((x) => x.id === s.userId);
    if (!u || u.active === false) { sessions.delete(t); return null; }
    return publicUser(u);
  }
  function logout(req) { const t = cookieToken(req); if (t) sessions.delete(t); }

  // ---------- rate limits (in memory) ----------
  const hits = new Map(); // key -> [timestamps]
  function tooMany(key, max, windowMs) {
    const now = Date.now();
    const list = (hits.get(key) || []).filter((t) => now - t < windowMs);
    hits.set(key, list);
    return list.length >= max;
  }
  function note(key) { (hits.get(key) || hits.set(key, []).get(key)).push(Date.now()); }
  function clear(key) { hits.delete(key); }
  const ip = (req) => String(req.headers["x-forwarded-for"] || req.socket.remoteAddress || "").split(",")[0].trim();

  function login(req, username, password) {
    const key = "login:" + String(username).toLowerCase() + "|" + ip(req);
    if (tooMany(key, 5, 15 * 60e3)) throw Object.assign(new Error("Too many failed attempts. Please wait 15 minutes and try again."), { status: 429 });
    const u = users().find((x) => x.username === String(username).toLowerCase().trim());
    const ok = checkPassword(u, password) && u.active !== false;
    if (!ok) { note(key); return null; }
    clear(key);
    const list = users();
    const stored = list.find((x) => x.id === u.id);
    stored.lastLogin = new Date().toISOString();
    saveUsers(list);
    return { user: publicUser(stored), token: startSession(u.id) };
  }

  // ---------- audit log ----------
  // Stores candidate IDs, never candidate names or CV contents, so deleting a candidate leaves no personal data here.
  function audit(req, user, action, target = "", detail = "") {
    const line = JSON.stringify({ at: new Date().toISOString(), user: user ? user.username : "-", role: user ? user.role : "-", action, target, detail: String(detail).slice(0, 300), ip: ip(req) });
    fs.appendFileSync(AUDIT, line + "\n", { mode: 0o600 });
  }
  function readAudit(limit = 300, filter = "") {
    if (!fs.existsSync(AUDIT)) return [];
    const lines = fs.readFileSync(AUDIT, "utf8").trim().split("\n").filter(Boolean);
    const rows = [];
    for (let i = lines.length - 1; i >= 0 && rows.length < limit; i--) {
      try { const r = JSON.parse(lines[i]); if (!filter || JSON.stringify(r).toLowerCase().includes(filter.toLowerCase())) rows.push(r); } catch { /* skip */ }
    }
    return rows;
  }

  // ---------- settings ----------
  const getSettings = () => ({ retentionMonths: 12, ...readJson(SETTINGS, {}) });
  function saveSettings(patch) {
    const s = getSettings();
    if (patch.retentionMonths !== undefined) {
      const m = Math.round(Number(patch.retentionMonths));
      if (!(m >= 1 && m <= 120)) throw Object.assign(new Error("Retention must be between 1 and 120 months."), { status: 400 });
      s.retentionMonths = m;
    }
    writeJson(SETTINGS, s);
    return s;
  }

  // ---------- secure-ish deletion of a stored file ----------
  // Overwrites the bytes before removing the file. Cloud disks and backups may still keep old copies,
  // so this is "best effort"; it does stop the file being served or read by the app.
  function shred(file) {
    try {
      if (!fs.existsSync(file)) return;
      const size = fs.statSync(file).size;
      const fd = fs.openSync(file, "r+");
      fs.writeSync(fd, crypto.randomBytes(Math.min(size, 50 * 1024 * 1024)), 0, Math.min(size, 50 * 1024 * 1024), 0);
      fs.closeSync(fd);
      fs.unlinkSync(file);
    } catch { try { fs.unlinkSync(file); } catch { /* already gone */ } }
  }

  return {
    ROLES, MIN_PASSWORD, users, publicUser, createUser, updateUser, login, logout, currentUser, sessionCookie,
    audit, readAudit, getSettings, saveSettings, tooMany, note, ip, shred,
  };
};
