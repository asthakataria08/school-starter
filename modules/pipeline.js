// Pipeline: every candidate as a card in a column for their stage. Tap a card to see details and change the stage.
App.register({
  id: "pipeline",
  title: "Pipeline",
  icon: "🗂️",
  async render(root, data) {
    const { h } = App;
    root.append(App.header("Pipeline", "Every candidate by hiring stage. Tap a card to see details."));

    let candidates;
    try {
      candidates = await App.api.listCandidates();
    } catch (err) {
      root.append(App.notice(err.message + " (Go to Settings.)", "red"));
      return;
    }

    let selectedId = null;
    const roleTitle = (c) => (App.opening(c.openingId) || {}).title || "Unknown role";

    // ---- filters ----
    const roleSelect = h("select", { onchange: drawBoard, "aria-label": "Filter by role" },
      h("option", { value: "" }, "All roles"),
      data.openings.map((o) => h("option", { value: o.id }, o.title))
    );
    const search = h("input", { type: "search", placeholder: "Search by name…", oninput: drawBoard, "aria-label": "Search by name" });

    const board = h("div", { class: "board" });
    const details = h("div", {});
    root.append(h("div", { class: "filters" }, roleSelect, search), board, details);

    function visible() {
      const q = search.value.trim().toLowerCase();
      return candidates.filter((c) =>
        (!roleSelect.value || c.openingId === roleSelect.value) &&
        (!q || c.name.toLowerCase().includes(q))
      );
    }

    // ---- the board ----
    function drawBoard() {
      const list = visible();
      board.replaceChildren(...App.STAGES.map((stage) => {
        const inStage = list.filter((c) => c.stage === stage);
        return h("div", { class: "column" },
          h("div", { class: "column-head" }, App.stageBadge(stage), h("span", { class: "muted" }, inStage.length)),
          inStage.map((c) =>
            h("div", {
              class: "cand" + (c.id === selectedId ? " selected" : ""),
              role: "button",
              tabindex: "0",
              onclick: () => select(c.id),
              onkeydown: (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); select(c.id); } },
            },
              h("strong", {}, c.name),
              h("div", { class: "muted" }, roleTitle(c)),
              h("div", { class: "muted" }, `${c.experienceYears || 0} yrs · ${App.date(c.appliedOn)}`)
            )
          )
        );
      }));
      if (!list.length) board.append(h("p", { class: "empty", style: { gridColumn: "1 / -1" } }, "No candidates match these filters."));
    }

    function select(id) {
      selectedId = id;
      drawBoard();
      drawDetails();
      details.scrollIntoView({ behavior: "smooth", block: "start" });
    }

    // ---- delete (HR Administrator only; the server checks too) ----
    function deleteBox(c) {
      const reason = h("input", { placeholder: "Reason, e.g. retention period over / candidate asked", maxlength: "200", style: { flex: "1 1 260px" } });
      const btn = h("button", { style: { color: "var(--red)", borderColor: "var(--red)" }, onclick: async () => {
        const typed = prompt(`This permanently deletes ${c.name}, their CV, recording and AI results. It can't be undone.\n\nType DELETE to confirm.`);
        if (typed !== "DELETE") return;
        btn.disabled = true;
        try {
          await App.api.deleteCandidate(c.id, reason.value.trim());
          candidates = candidates.filter((x) => x.id !== c.id);
          selectedId = null;
          drawBoard();
          details.replaceChildren(App.notice(`${c.name} and their files were deleted. The audit log records the deletion (without personal details).`, "green"));
        } catch (err) { btn.disabled = false; details.append(App.notice(err.message, "red")); }
      } }, "Delete candidate");
      return h("details", { style: { marginTop: "16px" } },
        h("summary", { class: "muted", style: { cursor: "pointer" } }, "Delete this candidate (HR Administrator)"),
        h("div", { class: "filters", style: { marginTop: "8px" } }, reason, btn));
    }

    // ---- details panel ----
    async function drawDetails() {
      const c = candidates.find((x) => x.id === selectedId);
      if (!c) { details.replaceChildren(); return; }

      const cvUrl = c.cv ? await App.api.fileUrl(c.cv) : null;
      const recUrl = c.recording ? await App.api.fileUrl(c.recording) : null;
      if (c.id !== selectedId) return; // another card was tapped while files loaded

      const stageSelect = h("select", { "aria-label": "Stage" }, App.STAGES.map((s) => {
        const opt = h("option", { value: s }, s);
        if (s === c.stage) opt.selected = true;
        return opt;
      }));
      const status = h("div", {});
      const saveBtn = h("button", { class: "primary", onclick: async () => {
        const stage = stageSelect.value;
        if (stage === c.stage) { status.replaceChildren(App.notice("Stage is already " + stage + ".")); return; }
        saveBtn.disabled = true;
        status.replaceChildren();
        try {
          await App.api.updateCandidate(c.id, { stage });
          c.stage = stage;
          drawBoard();
          stageBadgeSlot.replaceChildren(App.stageBadge(stage));
          status.replaceChildren(App.notice(`Saved: ${c.name} is now in ${stage}.`, "green"));
        } catch (err) {
          status.replaceChildren(App.notice(err.message, "red"));
        } finally {
          saveBtn.disabled = false;
        }
      } }, "Save");
      const stageBadgeSlot = h("span", {}, App.stageBadge(c.stage));

      const said = (c.transcript || "").trim();
      const about = (c.aboutMe || "").trim();

      details.replaceChildren(
        h("div", { class: "card" },
          h("h2", {}, c.name, " ", stageBadgeSlot),
          h("p", { class: "muted" }, `${roleTitle(c)} · applied ${App.date(c.appliedOn)}`),

          h("div", { class: "grid grid-2" },
            h("div", {},
              h("h3", {}, "Contact"),
              h("dl", { class: "kv" },
                h("dt", {}, "Email"), h("dd", {}, c.email ? h("a", { href: "mailto:" + c.email }, c.email) : "—"),
                h("dt", {}, "Phone"), h("dd", {}, c.phone ? h("a", { href: "tel:" + c.phone }, c.phone) : "—"),
                h("dt", {}, "Current school"), h("dd", {}, c.currentSchool || "—")
              )
            ),
            h("div", {},
              h("h3", {}, "Background"),
              h("dl", { class: "kv" },
                h("dt", {}, "Qualification"), h("dd", {}, c.qualification || "—"),
                h("dt", {}, "B.Ed"), h("dd", {}, c.bEd ? "Yes" : "No"),
                h("dt", {}, "Experience"), h("dd", {}, `${c.experienceYears || 0} years`),
                h("dt", {}, "Source"), h("dd", {}, (c.source || "—") + (c.sourceDetail ? ` (${c.sourceDetail})` : ""))
              )
            )
          ),

          h("h3", {}, "CV"),
          cvUrl
            ? h("p", {}, h("a", { class: "btn", href: cvUrl, target: "_blank", rel: "noopener" }, "📄 Open CV"))
            : h("p", { class: "muted" }, "No CV uploaded."),

          h("h3", {}, "Intro recording"),
          recUrl
            ? h("audio", { controls: true, preload: "none", src: recUrl, style: { width: "100%", maxWidth: "420px" } })
            : h("p", { class: "muted" }, "No recording."),

          h("h3", {}, said ? "What they said (transcript)" : "About me"),
          said || about
            ? h("pre", { class: "ai" }, said || about)
            : h("p", { class: "muted" }, "No transcript or about-me text."),

          App.can("update")
            ? [h("h3", {}, "Change stage"), h("div", { class: "filters" }, stageSelect, saveBtn)]
            : h("p", { class: "muted" }, "Your role can view candidates but not change their stage."),
          status,
          App.can("delete") ? deleteBox(c) : null
        )
      );
    }

    drawBoard();
  },
});
