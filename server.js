/*
 * server.js - the tiny backend used when the app runs on Railway ("live mode").
 * No npm packages: only Node's built-in modules. Start with:  node server.js
 *
 * Environment variables (set them in Railway → your service → Variables):
 *   ANTHROPIC_API_KEY  your Anthropic API key (kept on the server, never sent to browsers)
 *   ADMIN_PASSWORD     one-time SETUP KEY: needed to create the first HR Administrator account.
 *                      After that, every staff member logs in with their own username and password
 *                      (roles, audit log and deletion: see security.js).
 *   ANTHROPIC_MODEL    optional, defaults to claude-sonnet-5-5
 *   DATA_DIR           where applications and uploaded files are saved. On Railway, attach a
 *                      Volume mounted at /data and set DATA_DIR=/data, otherwise data is wiped on every deploy.
 *   PORT               set automatically by Railway
 *
 * On GitHub Pages this file is NOT used; the app falls back to "trial mode" (see app.js).
 */
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const vm = require("node:vm");
const makeSecurity = require("./security.js");

const ROOT = __dirname;
const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(ROOT, "storage"));
const FILES_DIR = path.join(DATA_DIR, "files");
const DB_FILE = path.join(DATA_DIR, "candidates.json");
const API_KEY = process.env.ANTHROPIC_API_KEY || "";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "";
const MODEL = process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5";
const API_BASE = process.env.ANTHROPIC_BASE_URL || "https://api.anthropic.com"; // override only for testing
const MAX_BODY = 15 * 1024 * 1024; // 15 MB per request (CV + short recording)

fs.mkdirSync(FILES_DIR, { recursive: true });
const sec = makeSecurity(DATA_DIR);

// ---------- tiny JSON "database" ----------
function loadSeed() {
  // Re-use the same fake candidates the browser uses (data/candidates.js)
  const code = fs.readFileSync(path.join(ROOT, "data", "candidates.js"), "utf8");
  const sandbox = { window: {} };
  vm.runInNewContext(code, sandbox);
  return sandbox.window.SCHOOL_DATA.candidates;
}
function readDb() {
  if (!fs.existsSync(DB_FILE)) writeDb(loadSeed());
  return JSON.parse(fs.readFileSync(DB_FILE, "utf8"));
}
function writeDb(list) {
  const tmp = DB_FILE + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(list, null, 1));
  fs.renameSync(tmp, DB_FILE);
}

// ---------- helpers ----------
const MIME = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml",
  ".pdf": "application/pdf", ".ico": "image/x-icon", ".md": "text/plain; charset=utf-8",
};
function send(res, status, body, headers = {}) {
  const isObj = typeof body === "object" && !Buffer.isBuffer(body);
  res.writeHead(status, { "Content-Type": isObj ? "application/json" : "text/plain; charset=utf-8", ...headers });
  res.end(isObj ? JSON.stringify(body) : body);
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (c) => {
      size += c.length;
      if (size > MAX_BODY) { reject(Object.assign(new Error("Upload too large (max 15 MB)"), { status: 413 })); req.destroy(); return; }
      chunks.push(c);
    });
    req.on("end", () => {
      try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {}); }
      catch { reject(Object.assign(new Error("Invalid JSON"), { status: 400 })); }
    });
    req.on("error", reject);
  });
}
function saveFile(file, allowed) {
  if (!file || !file.data) return null;
  const type = String(file.type || "").split(";")[0];
  if (!allowed.some((t) => type.startsWith(t))) throw Object.assign(new Error("File type not allowed: " + type), { status: 400 });
  const id = crypto.randomUUID();
  fs.writeFileSync(path.join(FILES_DIR, id), Buffer.from(file.data, "base64"));
  fs.writeFileSync(path.join(FILES_DIR, id + ".meta.json"), JSON.stringify({ type: file.type, name: file.name || id }));
  return id;
}
// CV files: PDF, Word (.docx) or a photo/scan of a paper CV. Exact types only (never SVG/HTML, which could run scripts).
const CV_TYPES = ["application/pdf", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "image/jpeg", "image/png", "image/webp"];
function saveFileExact(file, allowed) {
  if (!file || !file.data) return null;
  const type = String(file.type || "").split(";")[0].trim().toLowerCase();
  if (!allowed.includes(type)) throw Object.assign(new Error("File type not allowed: " + type), { status: 400 });
  return saveFile({ ...file, type }, allowed); // store only the plain type, never extra text a sender added
}
const clean = (v, max = 500) => (v === undefined || v === null ? "" : String(v).slice(0, max).trim());

// ---------- API ----------
// Build a new candidate record from submitted fields (used by the public form and by staff "Add CVs").
function newCandidate(b, extra = {}) {
  if (!clean(b.name) || !clean(b.email) || !clean(b.openingId)) throw Object.assign(new Error("Name, email and opening are required."), { status: 400 });
  const cvId = saveFileExact(b.cv, CV_TYPES);
  const recId = saveFile(b.recording, ["audio/", "video/"]);
  return {
    id: "C" + Date.now().toString(36).toUpperCase() + crypto.randomBytes(2).toString("hex").toUpperCase(),
    openingId: clean(b.openingId, 20), name: clean(b.name, 120), email: clean(b.email, 200), phone: clean(b.phone, 30),
    experienceYears: Number(b.experienceYears) || 0, currentSchool: clean(b.currentSchool, 200),
    qualification: clean(b.qualification, 300), bEd: Boolean(b.bEd),
    aboutMe: clean(b.aboutMe, 2000), transcript: clean(b.transcript, 4000),
    stage: "Applied", appliedOn: new Date().toISOString().slice(0, 10), source: clean(b.source, 50) || "Website",
    cv: cvId ? { name: clean(b.cv.name, 200) || "cv", kind: "server", id: cvId } : null,
    recording: recId ? { kind: "server", id: recId, type: b.recording.type, seconds: Number(b.recording.seconds) || 0 } : null,
    notes: [], ai: {},
    ...extra,
  };
}
const forbid = (res, what) => send(res, 403, { error: `Your role can't ${what}. Ask an HR Administrator if you need this.` });

async function api(req, res, url) {
  const p = url.pathname;
  const method = req.method;

  if (p === "/api/health") {
    return send(res, 200, { mode: "live", ai: Boolean(API_KEY), model: MODEL, auth: true, setupNeeded: sec.users().length === 0, setupKeySet: Boolean(ADMIN_PASSWORD) });
  }

  // Public: candidates apply through apply.html (limited per address to stop spam)
  if (p === "/api/apply" && method === "POST") {
    const key = "apply:" + sec.ip(req);
    if (sec.tooMany(key, 10, 3600e3)) return send(res, 429, { error: "Too many applications from this connection. Please try again later." });
    const c = newCandidate(await readBody(req));
    sec.note(key);
    const list = readDb();
    list.push(c);
    writeDb(list);
    sec.audit(req, null, "application received (public form)", c.id);
    return send(res, 201, { ok: true, id: c.id });
  }

  // Staff requests that change something must carry the app's header. Other websites can't add it,
  // which (with the SameSite cookie) blocks cross-site request forgery.
  if (method !== "GET" && req.headers["x-app"] !== "1") return send(res, 403, { error: "Request blocked." });

  // ---- first account, login, logout ----
  if (p === "/api/setup" && method === "POST") {
    const b = await readBody(req);
    if (sec.users().length) return send(res, 400, { error: "Setup is already done. Please log in." });
    if (!ADMIN_PASSWORD) return send(res, 400, { error: "Set ADMIN_PASSWORD on Railway (Variables) first. It is the one-time setup key." });
    const key = "setup:" + sec.ip(req);
    if (sec.tooMany(key, 5, 15 * 60e3)) return send(res, 429, { error: "Too many attempts. Please wait 15 minutes." });
    const given = Buffer.from(String(b.setupKey || "")), real = Buffer.from(ADMIN_PASSWORD);
    if (!(given.length === real.length && crypto.timingSafeEqual(given, real))) { sec.note(key); return send(res, 401, { error: "Setup key is not correct." }); }
    const u = sec.createUser({ name: b.name, username: String(b.username || "").toLowerCase().trim(), role: "HR Administrator", password: b.password });
    sec.audit(req, u, "first HR Administrator created", u.username);
    return send(res, 201, { ok: true });
  }
  if (p === "/api/login" && method === "POST") {
    const b = await readBody(req);
    const r = sec.login(req, b.username || "", b.password || "");
    if (!r) { sec.audit(req, null, "login failed", String(b.username || "").slice(0, 40)); return send(res, 401, { error: "Username or password is not correct." }); }
    sec.audit(req, r.user, "login");
    return send(res, 200, { user: r.user }, { "Set-Cookie": sec.sessionCookie(req, r.token, 12 * 3600) });
  }
  if (p === "/api/logout" && method === "POST") {
    const u = sec.currentUser(req);
    sec.logout(req);
    if (u) sec.audit(req, u, "logout");
    return send(res, 200, { ok: true }, { "Set-Cookie": sec.sessionCookie(req, "x", 0) });
  }

  // ---- everything below needs a logged-in staff member ----
  const user = sec.currentUser(req);
  if (!user) return send(res, 401, { error: "Please log in.", login: true });
  const can = (perm) => user.permissions.includes(perm);

  if (p === "/api/me" && method === "GET") return send(res, 200, { user });

  if (p === "/api/candidates" && method === "GET") {
    sec.audit(req, user, "viewed candidate list");
    return send(res, 200, readDb());
  }
  if (p === "/api/candidates" && method === "POST") {
    if (!can("create")) return forbid(res, "add candidates");
    const b = await readBody(req);
    const date = /^\d{4}-\d{2}-\d{2}$/.test(String(b.appliedOn || "")) ? b.appliedOn : undefined;
    const c = newCandidate(b, { ...(date ? { appliedOn: date } : {}), ...(b.sourceDetail ? { sourceDetail: clean(b.sourceDetail, 120) } : {}) });
    const list = readDb();
    list.push(c);
    writeDb(list);
    sec.audit(req, user, "added candidate", c.id, `source: ${c.source}`);
    return send(res, 201, { ok: true, id: c.id });
  }

  const m = p.match(/^\/api\/candidates\/([\w-]+)$/);
  if (m && method === "PATCH") {
    if (!can("update") && !can("feedback")) return forbid(res, "change candidates");
    const b = await readBody(req);
    const list = readDb();
    const c = list.find((x) => x.id === m[1]);
    if (!c) return send(res, 404, { error: "Candidate not found" });
    const keys = Object.keys(b).filter((k) => !["id", "cv", "recording"].includes(k));
    if (!can("update")) {
      const blocked = keys.filter((k) => !["ai", "notes"].includes(k));
      if (blocked.length) return forbid(res, `change ${blocked.join(", ")}`);
    }
    // Only roles with "verify" may change what HR has verified; for others the existing ticks are kept.
    if (b.ai && typeof b.ai === "object" && !can("verify")) {
      const before = JSON.stringify((c.ai && c.ai.verified) || {});
      if (JSON.stringify(b.ai.verified || {}) !== before && b.ai.verified !== undefined) return forbid(res, "mark items as verified");
      b.ai = { ...b.ai, verified: (c.ai && c.ai.verified) || undefined };
    }
    const detail = keys.map((k) => (k === "stage" ? `stage ${c.stage} → ${b.stage}` : k === "ai" ? "AI results/verification" : k)).join(", ");
    for (const k of keys) c[k] = b[k];
    writeDb(list);
    sec.audit(req, user, "updated candidate", c.id, detail);
    return send(res, 200, c);
  }
  if (m && method === "DELETE") {
    if (!can("delete")) return forbid(res, "delete candidates");
    const list = readDb();
    const i = list.findIndex((x) => x.id === m[1]);
    if (i < 0) return send(res, 404, { error: "Candidate not found" });
    const [c] = list.splice(i, 1);
    for (const ref of [c.cv, c.recording]) {
      if (ref && ref.kind === "server" && /^[\w-]+$/.test(ref.id)) { sec.shred(path.join(FILES_DIR, ref.id)); sec.shred(path.join(FILES_DIR, ref.id + ".meta.json")); }
    }
    writeDb(list);
    sec.audit(req, user, "deleted candidate and files", c.id, clean(url.searchParams.get("reason"), 200));
    return send(res, 200, { ok: true });
  }

  const f = p.match(/^\/api\/files\/([\w-]+)$/);
  if (f && method === "GET") {
    const file = path.join(FILES_DIR, f[1]);
    if (!fs.existsSync(file)) return send(res, 404, "Not found");
    const owner = readDb().find((c) => (c.cv && c.cv.id === f[1]) || (c.recording && c.recording.id === f[1]));
    sec.audit(req, user, "opened file", owner ? owner.id : f[1], owner && owner.recording && owner.recording.id === f[1] ? "recording" : "CV");
    const meta = JSON.parse(fs.readFileSync(file + ".meta.json", "utf8"));
    return send(res, 200, fs.readFileSync(file), { "Content-Type": meta.type || "application/octet-stream", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" });
  }

  // AI proxy: the browser sends { system, messages, max_tokens }; the key stays here.
  if (p === "/api/ai" && method === "POST") {
    if (!API_KEY) return send(res, 503, { error: "ANTHROPIC_API_KEY is not set on the server (Railway → Variables)." });
    const b = await readBody(req);
    sec.audit(req, user, "used AI");
    const r = await fetch(API_BASE + "/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": API_KEY, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model: b.model || MODEL, max_tokens: Math.min(Number(b.max_tokens) || 1500, 4000), system: b.system, messages: b.messages }),
    });
    const text = await r.text();
    res.writeHead(r.status, { "Content-Type": "application/json" });
    return res.end(text);
  }

  // ---- staff accounts (HR Administrator) ----
  if (p === "/api/users" && method === "GET") {
    if (!can("users")) return forbid(res, "manage staff accounts");
    return send(res, 200, { users: sec.users().map(sec.publicUser), roles: Object.keys(sec.ROLES), rolePermissions: sec.ROLES, minPassword: sec.MIN_PASSWORD });
  }
  if (p === "/api/users" && method === "POST") {
    if (!can("users")) return forbid(res, "manage staff accounts");
    const b = await readBody(req);
    const u = sec.createUser({ name: b.name, username: String(b.username || "").toLowerCase().trim(), role: b.role, password: b.password });
    sec.audit(req, user, "created staff account", u.username, u.role);
    return send(res, 201, u);
  }
  const um = p.match(/^\/api\/users\/([\w-]+)$/);
  if (um && method === "PATCH") {
    if (!can("users")) return forbid(res, "manage staff accounts");
    const b = await readBody(req);
    const { before, after } = sec.updateUser(um[1], { name: b.name, role: b.role, active: b.active, password: b.password });
    const changes = [before.role !== after.role && `role ${before.role} → ${after.role}`, before.active !== after.active && (after.active ? "re-activated" : "deactivated"),
      b.password !== undefined && "password reset", before.name !== after.name && "name changed"].filter(Boolean).join(", ");
    sec.audit(req, user, "changed staff account", after.username, changes);
    return send(res, 200, after);
  }

  // ---- audit log and settings ----
  if (p === "/api/audit" && method === "GET") {
    if (!can("audit")) return forbid(res, "read the audit log");
    return send(res, 200, sec.readAudit(Math.min(Number(url.searchParams.get("limit")) || 300, 2000), clean(url.searchParams.get("q"), 100)));
  }
  if (p === "/api/settings" && method === "GET") return send(res, 200, sec.getSettings());
  if (p === "/api/settings" && method === "PUT") {
    if (!can("retention")) return forbid(res, "change settings");
    const s = sec.saveSettings(await readBody(req));
    sec.audit(req, user, "changed settings", "", `retention ${s.retentionMonths} months`);
    return send(res, 200, s);
  }

  return send(res, 404, { error: "Unknown API route" });
}

// ---------- static files ----------
function serveStatic(req, res, url) {
  let rel = decodeURIComponent(url.pathname);
  if (rel === "/" || rel === "") rel = "/index.html";
  if (rel === "/apply") rel = "/apply.html";
  const file = path.normalize(path.join(ROOT, rel));
  const blocked = ["/storage", "/.git", "/server.js", "/security.js", "/scripts", "/node_modules"];
  if (!file.startsWith(ROOT) || blocked.some((b) => rel.startsWith(b)) || rel.includes("..")) return send(res, 403, "Forbidden");
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) return send(res, 404, "Not found");
    res.writeHead(200, { "Content-Type": MIME[path.extname(file)] || "application/octet-stream" });
    fs.createReadStream(file).pipe(res);
  });
}

http
  .createServer(async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    try {
      if (url.pathname.startsWith("/api/")) await api(req, res, url);
      else serveStatic(req, res, url);
    } catch (err) {
      console.error(err);
      if (!res.headersSent) send(res, err.status || 500, { error: err.message || "Server error" });
    }
  })
  .listen(PORT, () => {
    console.log(`School Starter running on port ${PORT}`);
    console.log(`  data: ${DATA_DIR}  |  AI: ${API_KEY ? "on (" + MODEL + ")" : "OFF - set ANTHROPIC_API_KEY"}  |  staff accounts: ${sec.users().length || (ADMIN_PASSWORD ? "none yet - open the app to create the first HR Administrator" : "none yet - set ADMIN_PASSWORD (setup key) first")}`);
  });
