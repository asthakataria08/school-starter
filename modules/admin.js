// Admin: staff accounts and roles, the audit log, and data retention (live mode).
// The server checks every permission again; this screen only hides what a role can't use.
App.register({
  id: "admin",
  title: "Admin",
  icon: "🔐",
  permission: ["users", "audit", "retention"], // HR Administrator; Principal / Management sees the audit log
  async render(root, data) {
    const { h } = App;
    const live = App.api.mode === "live";
    root.append(App.header("Admin", "Staff accounts, audit log and data retention"));
    if (!live) {
      root.append(App.notice("Trial mode has no logins or audit log. These features work in the live app (Railway). Retention below works on this browser's made-up data.", "amber"));
    }

    // ================= staff accounts =================
    if (live && App.can("users")) {
      const box = h("div", {});
      root.append(h("div", { class: "card" }, h("h2", {}, "Staff accounts"), box));
      const drawUsers = async (msg) => {
        let info;
        try { info = await App.api.listUsers(); } catch (err) { box.replaceChildren(App.notice(err.message, "red")); return; }
        const roleSelect = (value) => h("select", {}, info.roles.map((r) => { const o = h("option", { value: r }, r); if (r === value) o.selected = true; return o; }));

        const rows = info.users.map((u) => {
          const role = roleSelect(u.role);
          const out = h("div", {});
          const act = async (patch, label) => {
            try { await App.api.updateUser(u.id, patch); drawUsers(App.notice(`${u.name}: ${label}.`, "green")); }
            catch (err) { out.replaceChildren(App.notice(err.message, "red")); }
          };
          return { u, cells: [
            h("div", {}, h("strong", {}, u.name), h("div", { class: "muted" }, u.username + (u.id === App.api.user.id ? " (you)" : ""))),
            h("div", {}, role, " ", h("button", { onclick: () => role.value !== u.role && act({ role: role.value }, "role changed to " + role.value) }, "Save role")),
            u.active ? App.badge("Active", "green") : App.badge("Deactivated", "grey"),
            App.date(u.lastLogin),
            h("div", { style: { display: "flex", gap: "6px", flexWrap: "wrap" } },
              h("button", { onclick: () => {
                const pw = prompt(`New password for ${u.name} (at least ${info.minPassword} characters). Tell them in person or by phone, not by email.`);
                if (pw) act({ password: pw }, "password reset; they are logged out everywhere");
              } }, "Reset password"),
              u.id !== App.api.user.id
                ? h("button", { onclick: () => act({ active: !u.active }, u.active ? "deactivated and logged out" : "re-activated") }, u.active ? "Deactivate" : "Re-activate")
                : ""),
            out,
          ] };
        });

        const f = { name: h("input", {}), username: h("input", { placeholder: "e.g. priya.hr", autocomplete: "off" }), role: roleSelect("HR Executive"),
                    pw: h("input", { type: "password", autocomplete: "new-password" }) };
        const addOut = h("div", {});
        const addBtn = h("button", { class: "primary", onclick: async () => {
          addBtn.disabled = true;
          try {
            await App.api.createUser({ name: f.name.value, username: f.username.value, role: f.role.value, password: f.pw.value });
            drawUsers(App.notice(`Account created for ${f.name.value}. Give them their username and password in person.`, "green"));
          } catch (err) { addOut.replaceChildren(App.notice(err.message, "red")); addBtn.disabled = false; }
        } }, "Create account");

        box.replaceChildren(
          msg || "",
          App.table(
            [{ label: "Person", value: (r) => r.cells[0] }, { label: "Role", value: (r) => r.cells[1] }, { label: "Status", value: (r) => r.cells[2] },
             { label: "Last login", value: (r) => r.cells[3] }, { label: "", value: (r) => h("div", {}, r.cells[4], r.cells[5]) }],
            rows
          ),
          h("h3", {}, "Add a staff member"),
          h("div", { class: "row" },
            h("div", { class: "field" }, h("label", {}, "Name"), f.name),
            h("div", { class: "field" }, h("label", {}, "Username"), f.username)),
          h("div", { class: "row" },
            h("div", { class: "field" }, h("label", {}, "Role"), f.role),
            h("div", { class: "field" }, h("label", {}, `Password (at least ${info.minPassword} characters)`), f.pw)),
          addOut, addBtn,
          h("details", { style: { marginTop: "14px" } }, h("summary", { class: "muted", style: { cursor: "pointer" } }, "What each role can do"),
            App.table([{ label: "Role", value: (r) => r[0] }, { label: "Can", value: (r) => r[1].map(describe).join(" · ") }], Object.entries(info.rolePermissions)))
        );
      };
      drawUsers();
    }

    // ================= audit log =================
    if (live && App.can("audit")) {
      const q = h("input", { type: "search", placeholder: "Filter: a username, candidate ID or action", style: { flex: "1 1 260px" } });
      const box = h("div", {});
      const load = async () => {
        box.replaceChildren(App.notice("Loading…"));
        try {
          const rows = await App.api.audit(q.value.trim(), 300);
          box.replaceChildren(App.table(
            [{ label: "When", value: (r) => new Date(r.at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) },
             { label: "Who", value: (r) => (r.user === "-" ? "—" : `${r.user} (${r.role})`) },
             { label: "Action", value: (r) => r.action }, { label: "Candidate / item", value: (r) => r.target || "—" }, { label: "Detail", value: (r) => r.detail || "" }],
            rows, { empty: "No matching entries." }));
        } catch (err) { box.replaceChildren(App.notice(err.message, "red")); }
      };
      root.append(h("div", { class: "card" },
        h("h2", {}, "Audit log"),
        h("p", { class: "muted" }, "Every login, view, change, file opened, AI use and deletion. Candidates appear by ID only. Latest 300 shown."),
        h("div", { class: "filters" }, q, h("button", { onclick: load }, "Search")),
        box));
      q.addEventListener("keydown", (e) => { if (e.key === "Enter") load(); });
      load();
    }

    // ================= data retention =================
    if (App.can("retention")) {
      const box = h("div", {});
      root.append(h("div", { class: "card" }, h("h2", {}, "Data retention"), box));
      const seedIds = new Set((data.candidates || []).map((c) => c.id));
      const drawRetention = async (msg) => {
        let settings, candidates;
        try { [settings, candidates] = await Promise.all([App.api.getSettings(), App.api.listCandidates()]); }
        catch (err) { box.replaceChildren(App.notice(err.message, "red")); return; }
        const months = h("input", { type: "number", min: "1", max: "120", value: settings.retentionMonths, style: { width: "90px" } });
        const cutoff = new Date();
        cutoff.setMonth(cutoff.getMonth() - settings.retentionMonths);
        const cut = cutoff.toISOString().slice(0, 10);
        // Joined candidates become staff records, which are kept under HR rules, not this one.
        const due = candidates.filter((c) => c.stage !== "Joined" && (c.appliedOn || "9999") < cut);
        const samples = candidates.filter((c) => seedIds.has(c.id));
        const picked = new Set();
        const out = h("div", {});

        const delBtn = h("button", { style: { color: "var(--red)", borderColor: "var(--red)" }, onclick: async () => {
          if (!picked.size) return out.replaceChildren(App.notice("Tick the candidates to delete first.", "amber"));
          if (prompt(`Permanently delete ${picked.size} candidate(s) with their CVs, recordings and AI results?\nThis can't be undone. Type DELETE to confirm.`) !== "DELETE") return;
          delBtn.disabled = true;
          let ok = 0; const failed = [];
          for (const id of picked) {
            try { await App.api.deleteCandidate(id, `retention: older than ${settings.retentionMonths} months`); ok++; }
            catch (err) { failed.push(err.message); }
          }
          drawRetention(App.notice(`${ok} deleted.${failed.length ? " Problems: " + failed[0] : ""}`, failed.length ? "amber" : "green"));
        } }, "Delete ticked candidates");

        box.replaceChildren(
          msg || "",
          h("p", {}, "Candidates who were not hired are kept for a set time, then reviewed and deleted by a person. Nothing is deleted automatically."),
          h("div", { class: "filters" },
            h("label", {}, "Keep applications for ", months, " months "),
            h("button", { onclick: async () => {
              try { await App.api.saveSettings({ retentionMonths: Number(months.value) }); drawRetention(App.notice("Retention period saved.", "green")); }
              catch (err) { out.replaceChildren(App.notice(err.message, "red")); }
            } }, "Save")),
          h("h3", {}, `Due for review: received before ${App.date(cut)} (${due.length})`),
          App.table(
            [{ label: "", value: (c) => { const cb = h("input", { type: "checkbox", "aria-label": "Select " + c.name }); cb.onchange = () => (cb.checked ? picked.add(c.id) : picked.delete(c.id)); return cb; } },
             { label: "Candidate", value: (c) => c.name }, { label: "Role", value: (c) => (App.opening(c.openingId) || {}).title || "—" },
             { label: "Stage", value: (c) => App.stageBadge(c.stage) }, { label: "Received", value: (c) => App.date(c.appliedOn) }],
            due, { empty: "No candidates are past the retention period." }),
          due.length ? h("div", { class: "filters", style: { marginTop: "10px" } }, delBtn) : "",
          samples.length
            ? h("div", { style: { marginTop: "16px" } },
                h("h3", {}, `Sample (made-up) candidates: ${samples.length}`),
                h("p", { class: "muted" }, "The app starts with made-up candidates for practice. Remove them before real recruitment starts."),
                h("button", { onclick: async (e) => {
                  if (prompt(`Delete all ${samples.length} made-up sample candidates? Type DELETE to confirm.`) !== "DELETE") return;
                  e.target.disabled = true;
                  for (const c of samples) { try { await App.api.deleteCandidate(c.id, "removing sample data"); } catch { /* keep going */ } }
                  drawRetention(App.notice("Sample candidates removed.", "green"));
                } }, "Remove sample candidates"))
            : "",
          out
        );
      };
      drawRetention();
    }

    function describe(perm) {
      return { read: "view candidates and CVs", create: "add CVs", update: "change stages and details", feedback: "run AI screening and save notes", verify: "mark claims verified",
               delete: "delete candidates", users: "manage staff accounts", audit: "read the audit log", retention: "set retention" }[perm] || perm;
    }
  },
});
