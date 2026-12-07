import { contestsApi, problemsApi, submissionsApi } from "../api.js";
import {
  copyToClipboard,
  escapeHtml,
  formatCountdown,
  formatDateTime,
  formatLanguageLabel,
  openModal,
  renderDifficultyBadge,
  renderVerdictBadge,
  showToast,
} from "../components.js";
import { LANGUAGES, POLL_INTERVAL_MS, POLL_TIMEOUT_MS } from "../config.js";
import { createCodeEditor } from "../editor.js";
import { store } from "../store.js";

function buildSamplesList(problem, apiSamples) {
  const samples = [];
  if (problem.sample_input || problem.sample_output) {
    samples.push({
      input: problem.sample_input,
      expected_output: problem.sample_output,
    });
  }
  for (const s of apiSamples || []) {
    const duplicate = samples.some(
      (existing) =>
        existing.input === s.input && existing.expected_output === s.expected_output
    );
    if (!duplicate) {
      samples.push({ input: s.input, expected_output: s.expected_output });
    }
  }
  return samples;
}

export async function renderWorkspaceView(container, { params, query }) {
  container.innerHTML = `
    <div class="page-container">
      <div class="loading-center"><span class="spinner"></span> Loading coding workspace...</div>
    </div>
  `;

  const contestId = query.get("contestId");
  let pollTimer = null;
  let countdownTimer = null;
  let unsubscribeStore = null;
  let editor = null;

  function cleanup() {
    if (pollTimer) clearTimeout(pollTimer);
    if (countdownTimer) clearInterval(countdownTimer);
    if (unsubscribeStore) unsubscribeStore();
    if (editor) editor.destroy();
  }

  try {
    const problem = await problemsApi.getBySlug(params.slug);
    const [apiSamples, contest] = await Promise.all([
      problemsApi.getSamples(problem.id).catch(() => []),
      contestId ? contestsApi.getById(contestId).catch(() => null) : Promise.resolve(null),
    ]);

    const samples = buildSamplesList(problem, apiSamples);
    let currentLang = store.getPreferredLanguage();
    if (!LANGUAGES[currentLang]) currentLang = "python";
    let fontSize = 13.5;

    const backHref = contest ? `#/contests/${contest.id}` : "#/problems";
    const backLabel = contest ? `← ${contest.title}` : "← Problems";

    container.innerHTML = `
      <section class="workspace-shell">
        <div class="workspace-topbar">
          <div class="workspace-title-group">
            <a href="${backHref}" class="btn btn-secondary btn-sm">${escapeHtml(backLabel)}</a>
            <h1 class="workspace-title">${escapeHtml(problem.title)}</h1>
            ${renderDifficultyBadge(problem.difficulty)}
            ${
              contest
                ? `<span id="workspace-contest-timer" class="badge badge-accent mono">Contest #${contest.id}</span>`
                : ""
            }
          </div>
          <div class="workspace-limits">
            <span>Time: ${problem.time_limit_ms} ms</span>
            <span>&middot;</span>
            <span>Memory: ${problem.memory_limit_mb} MB</span>
          </div>
        </div>

        <div class="workspace-split">
          <div id="pane-left" class="pane-left">
            <div class="pane-tabs">
              <button class="pane-tab active" data-pane-tab="description">Description</button>
              <button class="pane-tab" data-pane-tab="submissions">My Submissions</button>
            </div>
            <div id="left-pane-body" class="pane-scroll"></div>
          </div>

          <div id="pane-divider" class="pane-divider" title="Drag to resize"></div>

          <div class="pane-right">
            <div class="editor-toolbar">
              <div class="editor-controls">
                <select id="lang-select" class="select" aria-label="Programming language">
                  ${Object.values(LANGUAGES)
                    .map(
                      (lang) =>
                        `<option value="${lang.id}" ${lang.id === currentLang ? "selected" : ""}>${escapeHtml(lang.label)}</option>`
                    )
                    .join("")}
                </select>
                <button id="btn-reset-code" type="button" class="btn btn-secondary btn-sm">Reset</button>
                <button id="btn-font-size" type="button" class="btn btn-ghost btn-sm mono" title="Toggle editor font size">Aa</button>
              </div>
              <div class="editor-controls">
                <button id="btn-submit-code" type="button" class="btn btn-primary">Submit Solution</button>
              </div>
            </div>

            <div id="editor-host" class="editor-host"></div>

            <div id="verdict-drawer" class="verdict-drawer hidden">
              <div class="verdict-drawer-header">
                <div style="display:flex;align-items:center;gap:10px;">
                  <strong>Submission Result</strong>
                  <span id="verdict-badge-host"></span>
                </div>
                <button id="btn-close-drawer" type="button" class="btn btn-ghost btn-sm">&times;</button>
              </div>
              <div id="verdict-drawer-body" class="verdict-drawer-body"></div>
            </div>
          </div>
        </div>
      </section>
    `;

    // Contest countdown badge
    if (contest) {
      const timerBadge = container.querySelector("#workspace-contest-timer");
      const updateTimer = () => {
        if (contest.status === "RUNNING") {
          timerBadge.textContent = `Live · Ends in ${formatCountdown(contest.end_time)}`;
        } else if (contest.status === "UPCOMING") {
          timerBadge.textContent = `Starts in ${formatCountdown(contest.start_time)}`;
        } else {
          timerBadge.textContent = `Contest Finished`;
        }
      };
      updateTimer();
      countdownTimer = setInterval(updateTimer, 1000);
    }

    // Left pane rendering
    const leftBody = container.querySelector("#left-pane-body");

    function renderDescriptionTab() {
      leftBody.innerHTML = `
        <div class="problem-section">
          <div class="problem-prose">${escapeHtml(problem.statement)}</div>
        </div>

        <div class="problem-section">
          <h3>Input Format</h3>
          <div class="problem-prose">${escapeHtml(problem.input_format)}</div>
        </div>

        <div class="problem-section">
          <h3>Output Format</h3>
          <div class="problem-prose">${escapeHtml(problem.output_format)}</div>
        </div>

        <div class="problem-section">
          <h3>Constraints</h3>
          <div class="io-box"><pre class="io-pre">${escapeHtml(problem.constraints)}</pre></div>
        </div>

        <div class="problem-section">
          <h3>Samples</h3>
          ${
            samples.length === 0
              ? `<p style="color: var(--text-secondary);">No sample test cases available.</p>`
              : samples
                  .map(
                    (sample, idx) => `
                  <div class="sample-card">
                    <div style="font-size:12px;font-weight:600;color:var(--text-secondary);">Sample ${idx + 1}</div>
                    <div class="sample-grid">
                      <div class="io-box">
                        <div class="io-box-header">
                          <span>Input</span>
                          <button type="button" class="btn btn-ghost btn-sm" data-copy-sample="in-${idx}">Copy</button>
                        </div>
                        <pre class="io-pre">${escapeHtml(sample.input)}</pre>
                      </div>
                      <div class="io-box">
                        <div class="io-box-header">
                          <span>Output</span>
                          <button type="button" class="btn btn-ghost btn-sm" data-copy-sample="out-${idx}">Copy</button>
                        </div>
                        <pre class="io-pre">${escapeHtml(sample.expected_output)}</pre>
                      </div>
                    </div>
                  </div>
                `
                  )
                  .join("")
          }
        </div>

        ${
          problem.explanation
            ? `
          <div class="problem-section">
            <h3>Explanation</h3>
            <div class="problem-prose">${escapeHtml(problem.explanation)}</div>
          </div>
        `
            : ""
        }
      `;

      leftBody.querySelectorAll("[data-copy-sample]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const [dir, indexStr] = btn.dataset.copySample.split("-");
          const sample = samples[Number(indexStr)];
          if (!sample) return;
          copyToClipboard(dir === "in" ? sample.input : sample.expected_output, btn);
        });
      });
    }

    async function renderSubmissionsTab() {
      leftBody.innerHTML = `<div class="loading-center"><span class="spinner"></span> Loading your submissions...</div>`;
      try {
        const allMine = await submissionsApi.mySubmissions(0, 100);
        const filtered = allMine.filter((s) => s.problem_id === problem.id);

        if (filtered.length === 0) {
          leftBody.innerHTML = `
            <div class="empty-state">
              <h3>No submissions yet</h3>
              <p>Submit your solution from the editor to see verdicts here.</p>
            </div>
          `;
          return;
        }

        leftBody.innerHTML = `
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Lang</th>
                  <th>Verdict</th>
                  <th>Submitted</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                ${filtered
                  .map(
                    (sub) => `
                  <tr>
                    <td class="mono">#${sub.id}</td>
                    <td>${escapeHtml(formatLanguageLabel(sub.language))}</td>
                    <td>${renderVerdictBadge(sub.status, sub.verdict)}</td>
                    <td style="font-size:12px;color:var(--text-secondary);">${escapeHtml(formatDateTime(sub.submitted_at))}</td>
                    <td style="text-align:right;">
                      <button type="button" class="btn btn-secondary btn-sm" data-inspect-sub="${sub.id}">Inspect</button>
                    </td>
                  </tr>
                `
                  )
                  .join("")}
              </tbody>
            </table>
          </div>
        `;

        leftBody.querySelectorAll("[data-inspect-sub]").forEach((btn) => {
          btn.addEventListener("click", async () => {
            try {
              const detail = await submissionsApi.getById(btn.dataset.inspectSub);
              const wrap = document.createElement("div");
              wrap.innerHTML = `
                <div style="display:flex;flex-wrap:wrap;gap:12px;align-items:center;margin-bottom:14px;">
                  ${renderVerdictBadge(detail.status, detail.verdict)}
                  <span class="badge badge-neutral">${escapeHtml(formatLanguageLabel(detail.language))}</span>
                  <span class="mono" style="font-size:12px;color:var(--text-secondary);">
                    ${detail.execution_time_ms ?? 0} ms &middot; ${detail.memory_used_kb ?? 0} KB
                  </span>
                </div>
                ${
                  detail.compiler_output
                    ? `<div style="margin-bottom:14px;"><strong style="font-size:12px;">Diagnostics</strong><pre class="compiler-log" style="margin-top:6px;">${escapeHtml(detail.compiler_output)}</pre></div>`
                    : ""
                }
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
                  <strong style="font-size:12px;">Source Code</strong>
                  <button type="button" class="btn btn-secondary btn-sm" id="modal-load-editor">Load into Editor</button>
                </div>
                <pre class="code-viewer">${escapeHtml(detail.source_code)}</pre>
              `;
              wrap.querySelector("#modal-load-editor").addEventListener("click", () => {
                if (LANGUAGES[detail.language]) {
                  currentLang = detail.language;
                  langSelect.value = detail.language;
                  store.setPreferredLanguage(detail.language);
                  editor.setLanguage(detail.language);
                }
                editor.setValue(detail.source_code);
                store.saveDraft(problem.id, currentLang, detail.source_code);
                showToast("Loaded submission into editor", "success", 2000);
              });
              openModal(`Submission #${detail.id}`, wrap);
            } catch (err) {
              showToast(err.message, "error");
            }
          });
        });
      } catch (err) {
        leftBody.innerHTML = `<div class="alert alert-danger">${escapeHtml(err.message)}</div>`;
      }
    }

    container.querySelectorAll("[data-pane-tab]").forEach((tabBtn) => {
      tabBtn.addEventListener("click", () => {
        container.querySelectorAll("[data-pane-tab]").forEach((b) => b.classList.remove("active"));
        tabBtn.classList.add("active");
        if (tabBtn.dataset.paneTab === "description") {
          renderDescriptionTab();
        } else {
          renderSubmissionsTab();
        }
      });
    });

    renderDescriptionTab();

    // Initialize code editor
    const editorHost = container.querySelector("#editor-host");
    const initialCode =
      store.getDraft(problem.id, currentLang) ?? LANGUAGES[currentLang].template;

    editor = createCodeEditor(editorHost, {
      language: currentLang,
      value: initialCode,
      theme: store.getState().theme,
      onChange: (code) => {
        store.saveDraft(problem.id, currentLang, code);
      },
    });

    unsubscribeStore = store.subscribe((nextState) => {
      if (editor) editor.setTheme(nextState.theme);
    });

    const langSelect = container.querySelector("#lang-select");
    langSelect.addEventListener("change", () => {
      store.saveDraft(problem.id, currentLang, editor.getValue());
      currentLang = langSelect.value;
      store.setPreferredLanguage(currentLang);
      editor.setLanguage(currentLang);
      const saved = store.getDraft(problem.id, currentLang);
      editor.setValue(saved ?? LANGUAGES[currentLang].template);
    });

    container.querySelector("#btn-reset-code").addEventListener("click", () => {
      const template = LANGUAGES[currentLang].template;
      editor.setValue(template);
      store.saveDraft(problem.id, currentLang, template);
      showToast("Reset to starter template", "info", 1800);
    });

    container.querySelector("#btn-font-size").addEventListener("click", () => {
      fontSize = fontSize === 13.5 ? 15.5 : 13.5;
      editor.setFontSize(fontSize);
    });

    // Draggable split pane divider
    const paneLeft = container.querySelector("#pane-left");
    const divider = container.querySelector("#pane-divider");
    const splitEl = container.querySelector(".workspace-split");
    let isDragging = false;

    divider.addEventListener("mousedown", () => {
      isDragging = true;
      divider.classList.add("dragging");
      document.body.style.userSelect = "none";
    });

    const onMouseMove = (event) => {
      if (!isDragging) return;
      const rect = splitEl.getBoundingClientRect();
      const pct = ((event.clientX - rect.left) / rect.width) * 100;
      const clamped = Math.min(70, Math.max(28, pct));
      paneLeft.style.width = `${clamped}%`;
      editor.resize();
    };

    const onMouseUp = () => {
      if (!isDragging) return;
      isDragging = false;
      divider.classList.remove("dragging");
      document.body.style.userSelect = "";
    };

    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);

    const originalCleanup = cleanup;
    const fullCleanup = () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
      originalCleanup();
    };

    // Verdict drawer & submission polling
    const drawer = container.querySelector("#verdict-drawer");
    const badgeHost = container.querySelector("#verdict-badge-host");
    const drawerBody = container.querySelector("#verdict-drawer-body");
    const submitBtn = container.querySelector("#btn-submit-code");

    container.querySelector("#btn-close-drawer").addEventListener("click", () => {
      drawer.classList.add("hidden");
      editor.resize();
    });

    function renderVerdictState(sub) {
      drawer.classList.remove("hidden");
      badgeHost.innerHTML = renderVerdictBadge(sub.status, sub.verdict);

      if (sub.status === "PENDING" || sub.status === "RUNNING") {
        drawerBody.innerHTML = `
          <div style="display:flex;align-items:center;gap:10px;color:var(--text-secondary);">
            <span class="spinner"></span>
            <span>Evaluating submission #${sub.id} against test cases...</span>
          </div>
        `;
      } else {
        drawerBody.innerHTML = `
          <div class="verdict-metrics">
            <span>Submission #${sub.id}</span>
            <span>Language: ${escapeHtml(formatLanguageLabel(sub.language))}</span>
            <span>Time: ${sub.execution_time_ms ?? 0} ms</span>
            <span>Memory: ${sub.memory_used_kb ?? 0} KB</span>
          </div>
          ${
            sub.compiler_output
              ? `<pre class="compiler-log">${escapeHtml(sub.compiler_output)}</pre>`
              : ""
          }
        `;
      }
      editor.resize();
    }

    submitBtn.addEventListener("click", async () => {
      const code = editor.getValue();
      if (!code.trim()) {
        showToast("Source code cannot be empty.", "warning");
        return;
      }

      if (pollTimer) clearTimeout(pollTimer);
      submitBtn.disabled = true;
      submitBtn.textContent = "Submitting...";

      try {
        const created = await submissionsApi.submit(problem.id, {
          language: currentLang,
          source_code: code,
          contest_id: contest ? contest.id : null,
        });

        renderVerdictState(created);
        const startedAt = Date.now();

        const poll = async () => {
          try {
            const latest = await submissionsApi.getById(created.id);
            renderVerdictState(latest);

            if (latest.status === "COMPLETED" || latest.status === "FAILED") {
              submitBtn.disabled = false;
              submitBtn.textContent = "Submit Solution";
              if (latest.verdict === "ACCEPTED") {
                store.markProblemSolved(problem.id);
                showToast("Accepted! Great job.", "success");
              } else {
                showToast(`Verdict: ${latest.verdict || latest.status}`, "warning");
              }
              return;
            }

            if (Date.now() - startedAt > POLL_TIMEOUT_MS) {
              submitBtn.disabled = false;
              submitBtn.textContent = "Submit Solution";
              showToast("Judging is taking longer than expected. Check My Submissions.", "info");
              return;
            }

            pollTimer = setTimeout(poll, POLL_INTERVAL_MS);
          } catch (err) {
            submitBtn.disabled = false;
            submitBtn.textContent = "Submit Solution";
            showToast(err.message, "error");
          }
        };

        pollTimer = setTimeout(poll, POLL_INTERVAL_MS);
      } catch (err) {
        submitBtn.disabled = false;
        submitBtn.textContent = "Submit Solution";
        showToast(err.message || "Submission failed.", "error");
      }
    });

    return fullCleanup;
  } catch (err) {
    container.innerHTML = `
      <div class="page-container">
        <div class="alert alert-danger">Could not load problem: ${escapeHtml(err.message)}</div>
        <a href="#/problems" class="btn btn-secondary">Back to Problems</a>
      </div>
    `;
    return cleanup;
  }
}
