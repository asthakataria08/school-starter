// Add CVs: staff upload CVs received outside the online form (newspaper ad, email, reference, job portal...).
// Accepts PDF (also scanned), Word (.docx) and photos of paper CVs. Claude reads each one (see cv-reader.js) to fill in the details; a person checks every field before saving.
App.register({
  id: "add-cvs",
  title: "Add CVs",
  icon: "📥",
  async render(root, data) {
    const { h } = App;
    root.append(
      App.header("Add CVs", "For CVs from newspaper ads, email, references, job portals and walk-ins"),
      App.notice("Claude reads each CV to save you typing. It can misread things, so please check every field before saving.", "blue")
    );

    let candidates;
    try {
      candidates = await App.api.listCandidates();
    } catch (err) {
      root.append(App.notice(err.message + " (Go to Settings.)", "red"));
      return;
    }

    const SOURCES = ["Newspaper ad", "Email", "Reference", "Job portal", "Direct (walk-in / by hand)", "Google Sheet", "Website"];
    const todayIso = new Date().toISOString().slice(0, 10);
    const NO_EMAIL = "not given";
    const openings = data.openings.filter((o) => o.status === "Open");

    // ---- step 1: role, source, files ----
    let openingId = App.store.get("addcvs:opening", openings[0].id);
    if (!openings.some((o) => o.id === openingId)) openingId = openings[0].id;
    const roleSelect = h("select", { id: "addcvs-role", onchange: () => App.store.set("addcvs:opening", roleSelect.value) },
      openings.map((o) => {
        const opt = h("option", { value: o.id }, o.title);
        if (o.id === openingId) opt.selected = true;
        return opt;
      }));
    const savedSource = App.store.get("addcvs:source", "Newspaper ad");
    const sourceSelect = h("select", { id: "addcvs-source", onchange: () => { App.store.set("addcvs:source", sourceSelect.value); detailHint(); } },
      SOURCES.map((x) => { const o = h("option", { value: x }, x); if (x === savedSource) o.selected = true; return o; }));
    const detailInput = h("input", { id: "addcvs-detail", maxlength: "120", value: App.store.get("addcvs:detail", ""),
      oninput: () => App.store.set("addcvs:detail", detailInput.value) });
    const dateInput = h("input", { id: "addcvs-date", type: "date", value: todayIso, max: todayIso });
    function detailHint() {
      detailInput.placeholder = { "Newspaper ad": "e.g. Lokmat, 20 Dec", Reference: "Referred by (staff or management name)", "Job portal": "e.g. Naukri",
        Email: "e.g. hr@ inbox", "Google Sheet": "e.g. sheet name / row" }[sourceSelect.value] || "Optional detail";
    }
    detailHint();
    const fileInput = h("input", { id: "addcvs-files", type: "file", accept: App.cv.ACCEPT, multiple: true, onchange: () => {
      addFiles([...fileInput.files]);
      fileInput.value = ""; // so the same file can be picked again
    } });

    const saveAllBtn = h("button", { class: "primary", onclick: saveAll }, "Save all checked CVs");
    const topStatus = h("div", {});
    const rowsBox = h("div", {});

    root.append(
      h("div", { class: "card" },
        h("div", { class: "row" },
          h("div", { class: "field" }, h("label", { for: "addcvs-role" }, "Role these CVs are for"), roleSelect),
          h("div", { class: "field" }, h("label", { for: "addcvs-source" }, "Source"), sourceSelect)
        ),
        h("div", { class: "row" },
          h("div", { class: "field" }, h("label", { for: "addcvs-detail" }, "Source detail"), detailInput),
          h("div", { class: "field" }, h("label", { for: "addcvs-date" }, "Received on"), dateInput)
        ),
        h("div", { class: "field" }, h("label", { for: "addcvs-files" }, "CV files: PDF (also scanned), Word (.docx) or photos of a paper CV. You can pick several."), fileInput,
          h("div", { class: "hint" }, "Please don't upload candidate photographs. The AI never uses photos.")),
        h("p", { class: "muted", style: { marginBottom: 0 } },
          "Tip for future advertisements: add a line such as \"Applications may be reviewed with the help of AI tools; final decisions are made by our staff.\"")
      ),
      rowsBox,
      h("div", { class: "filters" }, saveAllBtn),
      topStatus
    );
    saveAllBtn.hidden = true;

    // ---- duplicates ----
    const digits = (s) => String(s || "").replace(/\D/g, "").slice(-10);
    function duplicateOf(row) {
      const email = row.f.email.value.trim().toLowerCase();
      const phone = digits(row.f.phone.value);
      const hit = (c) => (email && email !== NO_EMAIL && String(c.email || "").toLowerCase() === email) || (phone.length === 10 && digits(c.phone) === phone);
      const existing = candidates.find(hit);
      if (existing) return `${existing.name} (already in ${existing.stage}, ${(App.opening(existing.openingId) || {}).title || "another role"})`;
      const other = rows.find((r) => r !== row && !r.saved && r.ready && hit({ email: r.f.email.value, phone: r.f.phone.value }));
      return other ? `${other.f.name.value || other.file.name} in this batch` : null;
    }

    // ---- one row per CV ----
    const rows = [];

    function field(label, input, wide) {
      return h("div", { class: "field", style: wide ? { flexBasis: "100%" } : null }, h("label", {}, label), input);
    }

    function addFiles(files) {
      files.forEach((file) => {
        const row = { file, base64: null, profile: null, ready: false, saved: false };
        row.f = {
          name: h("input", { autocomplete: "off" }),
          email: h("input", { type: "email", autocomplete: "off" }),
          phone: h("input", { type: "tel", autocomplete: "off" }),
          org: h("input", { autocomplete: "off" }),
          qual: h("input", { autocomplete: "off" }),
          years: h("input", { type: "number", min: "0", max: "60", value: "0" }),
          bEd: h("input", { type: "checkbox" }),
        };
        row.status = h("div", {});
        row.dup = h("div", {});
        row.saveBtn = h("button", { class: "primary", disabled: true, onclick: () => saveRow(row) }, "Save");
        row.removeBtn = h("button", { onclick: () => { rows.splice(rows.indexOf(row), 1); row.el.remove(); refreshButtons(); } }, "Remove");
        Object.values(row.f).forEach((inp) => inp.addEventListener("input", () => showDuplicate(row)));
        row.form = h("div", { hidden: true },
          h("div", { class: "row" },
            field("Full name *", row.f.name),
            field("Email", row.f.email),
            field("Phone", row.f.phone)
          ),
          h("div", { class: "row" },
            field("Current school / organisation", row.f.org),
            field("Highest qualification", row.f.qual),
            field("Years of experience", row.f.years)
          ),
          h("div", { class: "field" }, h("label", { style: { fontWeight: 400 } }, row.f.bEd, " Has a B.Ed (or equivalent)")),
          row.dup,
          h("div", { class: "filters", style: { marginBottom: 0 } }, row.saveBtn, row.removeBtn)
        );
        row.el = h("div", { class: "card" },
          h("div", { style: { display: "flex", justifyContent: "space-between", gap: "10px", flexWrap: "wrap", alignItems: "center" } },
            h("strong", { style: { overflowWrap: "anywhere" } }, "📄 " + file.name),
            h("span", { class: "muted" }, (file.size < 1024 * 1024 ? Math.max(1, Math.round(file.size / 1024)) + " KB" : (file.size / 1024 / 1024).toFixed(1) + " MB"))
          ),
          row.status,
          row.form
        );
        rows.push(row);
        rowsBox.append(row.el);
      });
      refreshButtons();
      processQueue();
    }

    // Read CVs one at a time, so Claude isn't sent many at once.
    let busy = false;
    async function processQueue() {
      if (busy) return;
      busy = true;
      for (const row of rows) {
        if (row.ready || row.failed) continue;
        await readRow(row);
      }
      busy = false;
      refreshButtons();
    }

    async function readRow(row) {
      const { file } = row;
      const bad = App.cv.problem(file);
      if (bad) {
        row.failed = true;
        row.status.replaceChildren(App.notice(bad, "red"));
        return;
      }
      row.status.replaceChildren(App.notice("Claude is reading this CV… (up to 30 seconds)"));
      try {
        row.base64 = await App.toBase64(file);
        const p = await App.cv.read(file, file.name);
        row.profile = p;
        row.f.name.value = p.name || "";
        row.f.email.value = p.email || "";
        row.f.phone.value = p.phone || "";
        row.f.org.value = p.currentOrganisation || "";
        row.f.qual.value = p.qualification || p.degree || "";
        row.f.years.value = Number.isFinite(Number(p.totalYears)) && p.totalYears !== null ? Math.round(Number(p.totalYears)) : 0;
        row.f.bEd.checked = p.bEd === true;
        const missing = [!p.name && "name", !p.email && "email", !p.phone && "phone"].filter(Boolean);
        const toCheck = [...(p.findings || []), ...(p.dateChecks || [])].filter((f) => f.status !== "Candidate-Declared").length;
        row.status.replaceChildren(App.notice(
          (missing.length ? `Read. The CV doesn't show: ${missing.join(", ")}. Please check the details below.` : "Read. Please check the details below, then save.") +
          (toCheck ? ` ${toCheck} item${toCheck === 1 ? "" : "s"} to verify later (see AI Screening).` : ""),
          missing.length ? "amber" : "green"));
      } catch (err) {
        // No AI (e.g. missing key)? Staff can still type the details in by hand.
        row.status.replaceChildren(App.notice(err.message + " You can type the details in yourself.", "red"));
        if (!row.base64) { row.failed = true; return; }
      }
      row.ready = true;
      row.form.hidden = false;
      row.saveBtn.disabled = false;
      showDuplicate(row);
    }

    function showDuplicate(row) {
      const d = duplicateOf(row);
      row.dup.replaceChildren(d ? App.notice("Possible duplicate: same email or phone as " + d + ". Check before saving.", "amber") : "");
    }

    function refreshButtons() {
      const pending = rows.filter((r) => r.ready && !r.saved);
      saveAllBtn.hidden = pending.length < 2;
      saveAllBtn.textContent = `Save all ${pending.length} checked CVs`;
    }

    async function saveRow(row) {
      const name = row.f.name.value.trim();
      if (!name) { row.status.replaceChildren(App.notice("Please type the candidate's name before saving.", "red")); return false; }
      const email = row.f.email.value.trim() || NO_EMAIL;
      row.saveBtn.disabled = true;
      row.removeBtn.disabled = true;
      try {
        const res = await App.api.apply({
          openingId: roleSelect.value,
          name,
          email,
          phone: row.f.phone.value.trim(),
          experienceYears: Number(row.f.years.value) || 0,
          currentSchool: row.f.org.value.trim(),
          qualification: row.f.qual.value.trim(),
          bEd: row.f.bEd.checked,
          aboutMe: "",
          transcript: "",
          source: sourceSelect.value,
          cv: { name: row.file.name, type: App.cv.mime(row.file), data: row.base64 },
        });
        // Keep what Claude read, so AI Screening doesn't need to read the CV again.
        // Add what the form endpoint doesn't take: received date, source detail, and what Claude read
        // (contact details are left out of the profile, so they aren't sent to Claude again when screening).
        let note = "";
        if (res && res.id) {
          const patch = { appliedOn: dateInput.value || todayIso, sourceDetail: detailInput.value.trim() };
          if (row.profile) {
            const { name: _n, email: _e, phone: _p, ...profile } = row.profile;
            patch.ai = { profile };
          }
          try { await App.api.updateCandidate(res.id, patch); }
          catch { note = " (The received date and CV summary weren't saved; AI Screening will read the CV again.)"; }
        }
        candidates = await App.api.listCandidates().catch(() => candidates);
        row.saved = true;
        row.form.hidden = true;
        const role = (App.opening(roleSelect.value) || {}).title || "";
        row.status.replaceChildren(
          App.notice(`Saved: ${name} is in Applied for ${role}.${email === NO_EMAIL ? " No email given yet: please get it from the candidate." : ""}${note}`, "green"),
          h("div", { style: { display: "flex", gap: "8px", flexWrap: "wrap" } },
            h("a", { class: "btn", href: "#/pipeline" }, "Open Pipeline"),
            h("a", { class: "btn", href: "#/ai-screening" }, "Open AI Screening"))
        );
        refreshButtons();
        return true;
      } catch (err) {
        row.status.replaceChildren(App.notice(err.message, "red"));
        row.saveBtn.disabled = false;
        row.removeBtn.disabled = false;
        return false;
      }
    }

    async function saveAll() {
      saveAllBtn.disabled = true;
      let ok = 0, failed = 0;
      for (const row of rows.filter((r) => r.ready && !r.saved)) {
        (await saveRow(row)) ? ok++ : failed++;
      }
      saveAllBtn.disabled = false;
      topStatus.replaceChildren(App.notice(`${ok} saved${failed ? `, ${failed} need attention (see above)` : ""}.`, failed ? "amber" : "green"));
    }
  },
});
