import { adminApi, contestsApi, problemsApi, submissionsApi } from "../api.js";
import {
  closeModal,
  copyToClipboard,
  escapeHtml,
  formatDateTime,
  formatLanguageLabel,
  openModal,
  renderContestStatusBadge,
  renderDifficultyBadge,
  renderVerdictBadge,
  showToast,
} from "../components.js";

function slugifyTitle(title) {
  return String(title || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 255);
}

function toLocalDateTimeInput(isoString) {
  if (!isoString) return "";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

function fromLocalDateTimeInput(localVal) {
  if (!localVal) return null;
  const date = new Date(localVal);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
}

function defaultContestWindow() {
  const start = new Date(Date.now() + 60 * 60 * 1000);
  start.setSeconds(0, 0);
  const end = new Date(start.getTime() + 120 * 60 * 1000);
  return {
    startLocal: toLocalDateTimeInput(start.toISOString()),
    endLocal: toLocalDateTimeInput(end.toISOString()),
    durationMinutes: 120,
  };
}

function openConfirmModal({ title, message, confirmLabel = "Delete", onConfirm }) {
  const body = document.createElement("div");
  body.innerHTML = `
    <p style="margin:0 0 18px;color:var(--text-secondary);line-height:1.55;">
      ${escapeHtml(message)}
    </p>
    <div id="confirm-error" class="alert alert-danger hidden"></div>
    <div class="modal-footer" style="margin-top:0;padding-top:14px;">
      <button type="button" class="btn btn-secondary" data-action="cancel">Cancel</button>
      <button type="button" class="btn btn-danger" data-action="confirm">${escapeHtml(confirmLabel)}</button>
    </div>
  `;

  body.querySelector('[data-action="cancel"]').addEventListener("click", closeModal);
  const confirmBtn = body.querySelector('[data-action="confirm"]');
  const errEl = body.querySelector("#confirm-error");

  confirmBtn.addEventListener("click", async () => {
    confirmBtn.disabled = true;
    confirmBtn.textContent = "Working...";
    errEl.classList.add("hidden");
    try {
      await onConfirm();
      closeModal();
    } catch (err) {
      errEl.textContent = err?.message || "Action failed.";
      errEl.classList.remove("hidden");
      confirmBtn.disabled = false;
      confirmBtn.textContent = confirmLabel;
    }
  });

  openModal(title, body);
}

export async function renderAdminView(container, { query }) {
  container.innerHTML = `
    <div class="page-container">
      <div class="loading-center"><span class="spinner"></span> Loading Admin Console...</div>
    </div>
  `;

  const validTabs = new Set(["problems", "contests", "submissions", "users"]);
  const requestedTab = query.get("tab");
  let activeTab = validTabs.has(requestedTab) ? requestedTab : "problems";

  const state = {
    problems: [],
    contests: [],
    submissions: [],
    users: [],
    submissionProblemFilter: query.get("problemId") || "ALL",
    submissionLangFilter: "ALL",
    submissionVerdictFilter: "ALL",
    problemSearch: "",
    problemDiffFilter: "ALL",
    problemVisFilter: "ALL",
    contestSearch: "",
    contestStatusFilter: "ALL",
    contestVisFilter: "ALL",
    userSearch: "",
    userRoleFilter: "ALL",
    userStatusFilter: "ALL",
  };

  async function loadAllData() {
    const entries = [
      { key: "problems", label: "GET /problems", run: () => problemsApi.list(0, 100) },
      { key: "contests", label: "GET /contests", run: () => contestsApi.list(0, 100) },
      { key: "submissions", label: "GET /submissions", run: () => adminApi.listSubmissions(0, 100) },
      { key: "users", label: "GET /users/", run: () => adminApi.listUsers(0, 100) },
    ];

    const results = await Promise.allSettled(entries.map((e) => e.run()));
    const errors = [];

    results.forEach((res, idx) => {
      const { key, label } = entries[idx];
      if (res.status === "fulfilled") {
        state[key] = res.value;
      } else {
        state[key] = [];
        errors.push(`${label}: ${res.reason?.message || "Failed"}`);
      }
    });

    if (errors.length === entries.length) {
      throw new Error(errors.join(" | "));
    }
    if (errors.length > 0) {
      showToast(`Some admin data failed to load (${errors.join("; ")})`, "warning", 6000);
    }
  }

  try {
    await loadAllData();
  } catch (err) {
    container.innerHTML = `
      <section class="page-container">
        <div class="alert alert-danger">
          Failed to load admin resources: ${escapeHtml(err?.message || "Unknown error")}
        </div>
      </section>
    `;
    return;
  }

  function renderShell() {
    const publicCount = state.problems.filter((p) => p.is_public).length;
    const activeContests = state.contests.filter(
      (c) => c.status === "RUNNING" || c.status === "UPCOMING"
    ).length;

    container.innerHTML = `
      <section class="page-container">
        <div class="page-header">
          <div>
            <h1 class="page-title">Admin Console</h1>
            <p class="page-subtitle">Create problems, manage hidden & sample test cases, schedule contests, and monitor submissions.</p>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button id="btn-admin-refresh" class="btn btn-secondary">Refresh Data</button>
            <button id="btn-quick-new-problem" class="btn btn-primary">+ New Problem</button>
            <button id="btn-quick-new-contest" class="btn btn-secondary">+ New Contest</button>
          </div>
        </div>

        <div class="stats-grid">
          <div class="stat-card">
            <div class="stat-label">Total Problems</div>
            <div class="stat-value">${state.problems.length}</div>
            <div class="form-hint" style="margin-top:4px;">${publicCount} public · ${
      state.problems.length - publicCount
    } draft</div>
          </div>
          <div class="stat-card">
            <div class="stat-label">Contests</div>
            <div class="stat-value">${state.contests.length}</div>
            <div class="form-hint" style="margin-top:4px;">${activeContests} upcoming / live</div>
          </div>
          <div class="stat-card">
            <div class="stat-label">Submissions Loaded</div>
            <div class="stat-value">${state.submissions.length}</div>
          </div>
          <div class="stat-card">
            <div class="stat-label">Registered Users</div>
            <div class="stat-value">${state.users.length}</div>
          </div>
        </div>

        <div class="tabs" role="tablist">
          <button class="tab-btn ${activeTab === "problems" ? "active" : ""}" data-admin-tab="problems">
            Problems (${state.problems.length})
          </button>
          <button class="tab-btn ${activeTab === "contests" ? "active" : ""}" data-admin-tab="contests">
            Contests (${state.contests.length})
          </button>
          <button class="tab-btn ${activeTab === "submissions" ? "active" : ""}" data-admin-tab="submissions">
            Submissions &amp; Judge (${state.submissions.length})
          </button>
          <button class="tab-btn ${activeTab === "users" ? "active" : ""}" data-admin-tab="users">
            Users (${state.users.length})
          </button>
        </div>

        <div id="admin-tab-host"></div>
      </section>
    `;

    container.querySelector("#btn-admin-refresh").addEventListener("click", async () => {
      try {
        await loadAllData();
        if (state.submissionProblemFilter !== "ALL") {
          state.submissions = await adminApi.listProblemSubmissions(
            state.submissionProblemFilter,
            0,
            100
          );
        }
        renderShell();
        showToast("Admin data refreshed", "success", 1800);
      } catch (err) {
        showToast(err?.message || "Refresh failed", "error");
      }
    });

    container.querySelector("#btn-quick-new-problem").addEventListener("click", () => {
      openProblemFormModal(null);
    });

    container.querySelector("#btn-quick-new-contest").addEventListener("click", () => {
      openContestFormModal(null);
    });

    container.querySelectorAll("[data-admin-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        activeTab = btn.dataset.adminTab;
        const nextHash = `#/admin?tab=${encodeURIComponent(activeTab)}`;
        if (window.location.hash !== nextHash) {
          history.replaceState(null, "", nextHash);
        }
        renderShell();
      });
    });

    const tabHost = container.querySelector("#admin-tab-host");
    if (activeTab === "problems") {
      renderProblemsTab(tabHost);
    } else if (activeTab === "contests") {
      renderContestsTab(tabHost);
    } else if (activeTab === "submissions") {
      renderSubmissionsTab(tabHost);
    } else if (activeTab === "users") {
      renderUsersTab(tabHost);
    }
  }

  /* ==================== PROBLEMS & TEST CASES ==================== */

  function renderProblemsTab(host) {
    host.innerHTML = `
      <div class="toolbar">
        <input id="admin-prob-search" class="input input-search" type="search"
          placeholder="Search problems by title or slug..."
          value="${escapeHtml(state.problemSearch)}" />
        <select id="admin-prob-diff" class="select">
          <option value="ALL">All Difficulties</option>
          <option value="Easy" ${state.problemDiffFilter === "Easy" ? "selected" : ""}>Easy</option>
          <option value="Medium" ${state.problemDiffFilter === "Medium" ? "selected" : ""}>Medium</option>
          <option value="Hard" ${state.problemDiffFilter === "Hard" ? "selected" : ""}>Hard</option>
        </select>
        <select id="admin-prob-vis" class="select">
          <option value="ALL">All Visibility</option>
          <option value="PUBLIC" ${state.problemVisFilter === "PUBLIC" ? "selected" : ""}>Public</option>
          <option value="DRAFT" ${state.problemVisFilter === "DRAFT" ? "selected" : ""}>Draft (Hidden)</option>
        </select>
        <button id="btn-tab-new-problem" class="btn btn-primary">+ Create Problem</button>
      </div>
      <div id="admin-problems-table"></div>
    `;

    const tableHost = host.querySelector("#admin-problems-table");

    function renderTable() {
      const term = state.problemSearch.trim().toLowerCase();
      const filtered = state.problems.filter((p) => {
        const matchSearch =
          !term || p.title.toLowerCase().includes(term) || p.slug.toLowerCase().includes(term);
        const matchDiff =
          state.problemDiffFilter === "ALL" || p.difficulty === state.problemDiffFilter;
        const matchVis =
          state.problemVisFilter === "ALL" ||
          (state.problemVisFilter === "PUBLIC" && p.is_public) ||
          (state.problemVisFilter === "DRAFT" && !p.is_public);
        return matchSearch && matchDiff && matchVis;
      });

      if (filtered.length === 0) {
        tableHost.innerHTML = `
          <div class="card empty-state">
            <h3>No problems match your filters</h3>
            <p>Create a new problem or adjust your search criteria.</p>
          </div>
        `;
        return;
      }

      tableHost.innerHTML = `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Title &amp; Slug</th>
                <th>Difficulty</th>
                <th>Limits</th>
                <th>Visibility</th>
                <th>Created</th>
                <th style="text-align:right;">Actions</th>
              </tr>
            </thead>
            <tbody>
              ${filtered
                .map(
                  (p) => `
                <tr>
                  <td class="mono">#${p.id}</td>
                  <td>
                    <div style="font-weight:600;">${escapeHtml(p.title)}</div>
                    <div class="mono" style="font-size:12px;color:var(--text-muted);">${escapeHtml(p.slug)}</div>
                  </td>
                  <td>${renderDifficultyBadge(p.difficulty)}</td>
                  <td class="mono" style="font-size:12px;color:var(--text-secondary);">
                    ${p.time_limit_ms} ms · ${p.memory_limit_mb} MB
                  </td>
                  <td>
                    ${
                      p.is_public
                        ? `<span class="badge badge-success">Public</span>`
                        : `<span class="badge badge-neutral">Draft</span>`
                    }
                  </td>
                  <td style="font-size:12px;color:var(--text-secondary);">
                    ${escapeHtml(formatDateTime(p.created_at))}
                  </td>
                  <td style="text-align:right;">
                    <div class="admin-actions">
                      <button type="button" class="btn btn-secondary btn-sm" data-prob-edit="${p.id}">Edit</button>
                      <button type="button" class="btn btn-secondary btn-sm" data-prob-tc="${p.id}">Test Cases</button>
                      <button type="button" class="btn btn-ghost btn-sm" data-prob-subs="${p.id}">Submissions</button>
                      <button type="button" class="btn btn-danger-outline btn-sm" data-prob-del="${p.id}">Delete</button>
                    </div>
                  </td>
                </tr>
              `
                )
                .join("")}
            </tbody>
          </table>
        </div>
      `;

      tableHost.querySelectorAll("[data-prob-edit]").forEach((btn) => {
        btn.addEventListener("click", () => openProblemFormModal(Number(btn.dataset.probEdit)));
      });

      tableHost.querySelectorAll("[data-prob-tc]").forEach((btn) => {
        const pid = Number(btn.dataset.probTc);
        const problem = state.problems.find((p) => p.id === pid);
        btn.addEventListener("click", () => openTestCasesModal(problem));
      });

      tableHost.querySelectorAll("[data-prob-subs]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          state.submissionProblemFilter = btn.dataset.probSubs;
          activeTab = "submissions";
          try {
            state.submissions = await adminApi.listProblemSubmissions(
              state.submissionProblemFilter,
              0,
              100
            );
          } catch (err) {
            showToast(err?.message || "Failed to load problem submissions", "error");
          }
          renderShell();
        });
      });

      tableHost.querySelectorAll("[data-prob-del]").forEach((btn) => {
        const pid = Number(btn.dataset.probDel);
        const problem = state.problems.find((p) => p.id === pid);
        btn.addEventListener("click", () => {
          openConfirmModal({
            title: "Delete Problem",
            message: `Are you sure you want to permanently delete "${
              problem?.title || `#${pid}`
            }"? All associated test cases and submissions will also be deleted.`,
            confirmLabel: "Delete Problem",
            onConfirm: async () => {
              await adminApi.deleteProblem(pid);
              state.problems = state.problems.filter((p) => p.id !== pid);
              showToast("Problem deleted", "success");
              renderShell();
            },
          });
        });
      });
    }

    host.querySelector("#admin-prob-search").addEventListener("input", (e) => {
      state.problemSearch = e.target.value;
      renderTable();
    });
    host.querySelector("#admin-prob-diff").addEventListener("change", (e) => {
      state.problemDiffFilter = e.target.value;
      renderTable();
    });
    host.querySelector("#admin-prob-vis").addEventListener("change", (e) => {
      state.problemVisFilter = e.target.value;
      renderTable();
    });
    host.querySelector("#btn-tab-new-problem").addEventListener("click", () => {
      openProblemFormModal(null);
    });

    renderTable();
  }

  async function openProblemFormModal(problemId = null) {
    const isEdit = problemId !== null;
    let problem = null;

    if (isEdit) {
      openModal(
        "Edit Problem",
        `<div class="loading-center"><span class="spinner"></span> Loading problem details...</div>`,
        { size: "xl" }
      );
      try {
        problem = await problemsApi.getById(problemId);
      } catch (err) {
        closeModal();
        showToast(err?.message || "Could not load problem", "error");
        return;
      }
    }

    const body = document.createElement("form");
    body.innerHTML = `
      <div id="problem-form-error" class="alert alert-danger hidden"></div>

      <div class="form-grid-2">
        <div class="form-group">
          <label class="form-label" for="pf-title">Title *</label>
          <input id="pf-title" name="title" class="input" type="text" maxlength="255" required
            placeholder="e.g. Two Sum" value="${escapeHtml(problem?.title || "")}" />
        </div>
        <div class="form-group">
          <label class="form-label" for="pf-slug">Slug *</label>
          <input id="pf-slug" name="slug" class="input mono" type="text" maxlength="255" required
            placeholder="e.g. two-sum" value="${escapeHtml(problem?.slug || "")}" />
        </div>
      </div>

      <div class="form-grid-3">
        <div class="form-group">
          <label class="form-label" for="pf-difficulty">Difficulty *</label>
          <select id="pf-difficulty" name="difficulty" class="select" required>
            <option value="Easy" ${problem?.difficulty === "Easy" ? "selected" : ""}>Easy</option>
            <option value="Medium" ${problem?.difficulty === "Medium" ? "selected" : ""}>Medium</option>
            <option value="Hard" ${problem?.difficulty === "Hard" ? "selected" : ""}>Hard</option>
          </select>
        </div>
        <div class="form-group">
          <label class="form-label" for="pf-time">Time Limit (ms) *</label>
          <input id="pf-time" name="time_limit_ms" class="input mono" type="number" min="1" required
            value="${problem?.time_limit_ms ?? 1000}" />
        </div>
        <div class="form-group">
          <label class="form-label" for="pf-memory">Memory Limit (MB) *</label>
          <input id="pf-memory" name="memory_limit_mb" class="input mono" type="number" min="1" required
            value="${problem?.memory_limit_mb ?? 256}" />
        </div>
      </div>

      <div class="form-group">
        <label class="checkbox-row">
          <input id="pf-public" name="is_public" type="checkbox" ${problem?.is_public ? "checked" : ""} />
          <span>Publicly visible in Problem Set</span>
        </label>
      </div>

      <div class="form-group">
        <label class="form-label" for="pf-statement">Problem Statement *</label>
        <textarea id="pf-statement" name="statement" class="textarea" rows="5" required
          placeholder="Describe the problem statement clearly...">${escapeHtml(
            problem?.statement || ""
          )}</textarea>
      </div>

      <div class="form-grid-2">
        <div class="form-group">
          <label class="form-label" for="pf-input-fmt">Input Format *</label>
          <textarea id="pf-input-fmt" name="input_format" class="textarea" rows="3" required
            placeholder="Describe input lines and types...">${escapeHtml(
              problem?.input_format || ""
            )}</textarea>
        </div>
        <div class="form-group">
          <label class="form-label" for="pf-output-fmt">Output Format *</label>
          <textarea id="pf-output-fmt" name="output_format" class="textarea" rows="3" required
            placeholder="Describe expected output format...">${escapeHtml(
              problem?.output_format || ""
            )}</textarea>
        </div>
      </div>

      <div class="form-group">
        <label class="form-label" for="pf-constraints">Constraints *</label>
        <textarea id="pf-constraints" name="constraints" class="textarea textarea-mono" rows="2" required
          placeholder="1 <= n <= 10^5">${escapeHtml(problem?.constraints || "")}</textarea>
      </div>

      <div class="form-grid-2">
        <div class="form-group">
          <label class="form-label" for="pf-sample-in">Sample Input *</label>
          <textarea id="pf-sample-in" name="sample_input" class="textarea textarea-mono" rows="3" required
            placeholder="4\n2 7 11 15\n9">${escapeHtml(problem?.sample_input || "")}</textarea>
        </div>
        <div class="form-group">
          <label class="form-label" for="pf-sample-out">Sample Output *</label>
          <textarea id="pf-sample-out" name="sample_output" class="textarea textarea-mono" rows="3" required
            placeholder="0 1">${escapeHtml(problem?.sample_output || "")}</textarea>
        </div>
      </div>

      <div class="form-group">
        <label class="form-label" for="pf-explanation">Explanation (Optional)</label>
        <textarea id="pf-explanation" name="explanation" class="textarea" rows="2"
          placeholder="Explain how sample input produces sample output...">${escapeHtml(
            problem?.explanation || ""
          )}</textarea>
      </div>

      <div class="modal-footer">
        <button type="button" class="btn btn-secondary" data-action="cancel">Cancel</button>
        <button type="submit" class="btn btn-primary" id="pf-submit">
          ${isEdit ? "Save Changes" : "Create Problem"}
        </button>
      </div>
    `;

    const titleInput = body.querySelector("#pf-title");
    const slugInput = body.querySelector("#pf-slug");
    let slugManuallyEdited = isEdit;

    slugInput.addEventListener("input", () => {
      slugManuallyEdited = slugInput.value.trim().length > 0;
    });

    titleInput.addEventListener("input", () => {
      if (!slugManuallyEdited) {
        slugInput.value = slugifyTitle(titleInput.value);
      }
    });

    body.querySelector('[data-action="cancel"]').addEventListener("click", closeModal);

    body.addEventListener("submit", async (e) => {
      e.preventDefault();
      const errEl = body.querySelector("#problem-form-error");
      const submitBtn = body.querySelector("#pf-submit");
      errEl.classList.add("hidden");

      const payload = {
        title: body.title.value.trim(),
        slug: body.slug.value.trim(),
        difficulty: body.difficulty.value,
        time_limit_ms: Number(body.time_limit_ms.value),
        memory_limit_mb: Number(body.memory_limit_mb.value),
        is_public: body.is_public.checked,
        statement: body.statement.value,
        input_format: body.input_format.value,
        output_format: body.output_format.value,
        constraints: body.constraints.value,
        sample_input: body.sample_input.value,
        sample_output: body.sample_output.value,
        explanation: body.explanation.value.trim() || null,
      };

      submitBtn.disabled = true;
      submitBtn.textContent = isEdit ? "Saving..." : "Creating...";

      try {
        const saved = isEdit
          ? await adminApi.updateProblem(problemId, payload)
          : await adminApi.createProblem(payload);

        state.problems = await problemsApi.list(0, 100);
        closeModal();
        renderShell();
        showToast(
          isEdit ? `Updated "${saved.title}"` : `Created "${saved.title}"`,
          "success"
        );
      } catch (err) {
        errEl.textContent = err?.message || "Failed to save problem.";
        errEl.classList.remove("hidden");
        submitBtn.disabled = false;
        submitBtn.textContent = isEdit ? "Save Changes" : "Create Problem";
      }
    });

    openModal(
      isEdit ? `Edit Problem #${problemId}` : "Create New Problem",
      body,
      { size: "xl" }
    );
  }

  async function openTestCasesModal(problem) {
    if (!problem) return;

    const containerEl = document.createElement("div");
    let testCases = [];
    let editingTestCaseId = null;

    async function fetchAndRender() {
      containerEl.innerHTML = `
        <div class="loading-center"><span class="spinner"></span> Loading test cases...</div>
      `;
      try {
        testCases = await adminApi.listTestCases(problem.id);
      } catch (err) {
        containerEl.innerHTML = `<div class="alert alert-danger">${escapeHtml(
          err?.message || "Could not load test cases."
        )}</div>`;
        return;
      }
      renderManager();
    }

    function renderManager() {
      const editingTc = editingTestCaseId
        ? testCases.find((t) => t.id === editingTestCaseId)
        : null;

      containerEl.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:14px;flex-wrap:wrap;">
          <div>
            <span class="badge badge-neutral">${testCases.length} total</span>
            <span class="badge badge-info">${testCases.filter((t) => t.is_sample).length} sample</span>
            <span class="badge badge-warning">${testCases.filter((t) => t.is_hidden).length} hidden</span>
          </div>
          ${
            editingTc
              ? `<button type="button" class="btn btn-secondary btn-sm" id="tc-cancel-edit">New Test Case Mode</button>`
              : ""
          }
        </div>

        <form id="tc-form" class="card" style="margin-bottom:18px;background:var(--bg-elevated);">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
            <strong style="font-size:14px;">
              ${editingTc ? `Edit Test Case #${editingTc.id}` : "Add New Test Case"}
            </strong>
            <span class="form-hint">A test case cannot be both sample and hidden.</span>
          </div>

          <div id="tc-form-error" class="alert alert-danger hidden"></div>

          <div class="form-grid-2">
            <div class="form-group">
              <label class="form-label" for="tc-input">Input *</label>
              <textarea id="tc-input" name="input" class="textarea textarea-mono" rows="4" required
                placeholder="Standard input...">${escapeHtml(editingTc?.input ?? "")}</textarea>
            </div>
            <div class="form-group">
              <label class="form-label" for="tc-output">Expected Output *</label>
              <textarea id="tc-output" name="expected_output" class="textarea textarea-mono" rows="4" required
                placeholder="Expected stdout...">${escapeHtml(editingTc?.expected_output ?? "")}</textarea>
            </div>
          </div>

          <div style="display:flex;justify-content:space-between;align-items:center;gap:14px;flex-wrap:wrap;">
            <div style="display:flex;gap:18px;flex-wrap:wrap;">
              <label class="checkbox-row">
                <input id="tc-sample" name="is_sample" type="checkbox" ${
                  editingTc ? (editingTc.is_sample ? "checked" : "") : ""
                } />
                <span>Sample test case</span>
              </label>
              <label class="checkbox-row">
                <input id="tc-hidden" name="is_hidden" type="checkbox" ${
                  editingTc ? (editingTc.is_hidden ? "checked" : "") : "checked"
                } />
                <span>Hidden test case</span>
              </label>
            </div>
            <div style="display:flex;gap:8px;">
              ${
                editingTc
                  ? `<button type="button" class="btn btn-secondary btn-sm" id="tc-cancel-btn">Cancel</button>`
                  : ""
              }
              <button type="submit" class="btn btn-primary btn-sm" id="tc-submit-btn">
                ${editingTc ? "Update Test Case" : "+ Add Test Case"}
              </button>
            </div>
          </div>
        </form>

        <div id="tc-list-host">
          ${
            testCases.length === 0
              ? `<div class="card empty-state"><h3>No test cases yet</h3><p>Add sample and hidden test cases above to enable judging.</p></div>`
              : testCases
                  .map(
                    (tc, idx) => `
                  <div class="admin-tc-card">
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
                      <div style="display:flex;align-items:center;gap:8px;">
                        <strong class="mono">#${tc.id}</strong>
                        <span style="font-size:12px;color:var(--text-muted);">Case ${idx + 1}</span>
                        ${
                          tc.is_sample
                            ? `<span class="badge badge-info">Sample</span>`
                            : ""
                        }
                        ${
                          tc.is_hidden
                            ? `<span class="badge badge-warning">Hidden</span>`
                            : `<span class="badge badge-success">Visible</span>`
                        }
                      </div>
                      <div class="admin-actions">
                        <button type="button" class="btn btn-secondary btn-sm" data-tc-edit="${tc.id}">Edit</button>
                        <button type="button" class="btn btn-danger-outline btn-sm" data-tc-del="${tc.id}">Delete</button>
                      </div>
                    </div>
                    <div class="admin-tc-io">
                      <div>
                        <div class="form-label" style="font-size:11.5px;">Input</div>
                        <pre class="admin-tc-pre">${escapeHtml(tc.input)}</pre>
                      </div>
                      <div>
                        <div class="form-label" style="font-size:11.5px;">Expected Output</div>
                        <pre class="admin-tc-pre">${escapeHtml(tc.expected_output)}</pre>
                      </div>
                    </div>
                  </div>
                `
                  )
                  .join("")
          }
        </div>
      `;

      const form = containerEl.querySelector("#tc-form");
      const sampleCb = form.querySelector("#tc-sample");
      const hiddenCb = form.querySelector("#tc-hidden");

      sampleCb.addEventListener("change", () => {
        if (sampleCb.checked) hiddenCb.checked = false;
      });
      hiddenCb.addEventListener("change", () => {
        if (hiddenCb.checked) sampleCb.checked = false;
      });

      containerEl.querySelector("#tc-cancel-edit")?.addEventListener("click", () => {
        editingTestCaseId = null;
        renderManager();
      });
      containerEl.querySelector("#tc-cancel-btn")?.addEventListener("click", () => {
        editingTestCaseId = null;
        renderManager();
      });

      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        const errEl = form.querySelector("#tc-form-error");
        const submitBtn = form.querySelector("#tc-submit-btn");
        errEl.classList.add("hidden");

        const payload = {
          input: form.input.value,
          expected_output: form.expected_output.value,
          is_sample: sampleCb.checked,
          is_hidden: hiddenCb.checked,
        };

        submitBtn.disabled = true;
        try {
          if (editingTc) {
            await adminApi.updateTestCase(editingTc.id, payload);
            showToast(`Updated test case #${editingTc.id}`, "success");
            editingTestCaseId = null;
          } else {
            await adminApi.createTestCase(problem.id, payload);
            showToast("Test case added", "success");
          }
          await fetchAndRender();
        } catch (err) {
          errEl.textContent = err?.message || "Could not save test case.";
          errEl.classList.remove("hidden");
          submitBtn.disabled = false;
        }
      });

      containerEl.querySelectorAll("[data-tc-edit]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const tcId = Number(btn.dataset.tcEdit);
          try {
            const freshTc = await adminApi.getTestCase(tcId);
            testCases = testCases.map((t) => (t.id === tcId ? freshTc : t));
            editingTestCaseId = tcId;
            renderManager();
            containerEl.querySelector("#tc-input")?.focus();
          } catch (err) {
            showToast(err?.message || "Failed to load test case", "error");
          }
        });
      });

      containerEl.querySelectorAll("[data-tc-del]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const tcId = Number(btn.dataset.tcDel);
          btn.disabled = true;
          btn.textContent = "Deleting...";
          try {
            await adminApi.deleteTestCase(tcId);
            showToast(`Test case #${tcId} deleted`, "success");
            if (editingTestCaseId === tcId) editingTestCaseId = null;
            await fetchAndRender();
          } catch (err) {
            showToast(err?.message || "Could not delete test case", "error");
            btn.disabled = false;
            btn.textContent = "Delete";
          }
        });
      });
    }

    openModal(`Test Cases — ${problem.title} (#${problem.id})`, containerEl, { size: "xl" });
    await fetchAndRender();
  }

  /* ==================== CONTESTS ==================== */

  function renderContestsTab(host) {
    host.innerHTML = `
      <div class="toolbar">
        <input id="admin-contest-search" class="input input-search" type="search"
          placeholder="Search contests by title..."
          value="${escapeHtml(state.contestSearch)}" />
        <select id="admin-contest-status" class="select">
          <option value="ALL">All Statuses</option>
          <option value="UPCOMING" ${state.contestStatusFilter === "UPCOMING" ? "selected" : ""}>Upcoming</option>
          <option value="RUNNING" ${state.contestStatusFilter === "RUNNING" ? "selected" : ""}>Live Now</option>
          <option value="FINISHED" ${state.contestStatusFilter === "FINISHED" ? "selected" : ""}>Finished</option>
        </select>
        <select id="admin-contest-vis" class="select">
          <option value="ALL">All Visibility</option>
          <option value="PUBLIC" ${state.contestVisFilter === "PUBLIC" ? "selected" : ""}>PUBLIC</option>
          <option value="PRIVATE" ${state.contestVisFilter === "PRIVATE" ? "selected" : ""}>PRIVATE</option>
        </select>
        <button id="btn-tab-new-contest" class="btn btn-primary">+ Create Contest</button>
      </div>
      <div id="admin-contests-table"></div>
    `;

    const tableHost = host.querySelector("#admin-contests-table");

    function renderTable() {
      const term = state.contestSearch.trim().toLowerCase();
      const filtered = state.contests.filter((c) => {
        const matchSearch = !term || c.title.toLowerCase().includes(term);
        const matchStatus =
          state.contestStatusFilter === "ALL" || c.status === state.contestStatusFilter;
        const matchVis =
          state.contestVisFilter === "ALL" || c.visibility === state.contestVisFilter;
        return matchSearch && matchStatus && matchVis;
      });

      if (filtered.length === 0) {
        tableHost.innerHTML = `
          <div class="card empty-state">
            <h3>No contests match your filters</h3>
            <p>Schedule a new contest or adjust your filter settings.</p>
          </div>
        `;
        return;
      }

      tableHost.innerHTML = `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Title</th>
                <th>Status</th>
                <th>Visibility</th>
                <th>Schedule</th>
                <th>Duration</th>
                <th>Active</th>
                <th style="text-align:right;">Actions</th>
              </tr>
            </thead>
            <tbody>
              ${filtered
                .map(
                  (c) => `
                <tr>
                  <td class="mono">#${c.id}</td>
                  <td>
                    <div style="font-weight:600;">${escapeHtml(c.title)}</div>
                    <div style="font-size:12px;color:var(--text-secondary);max-width:260px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
                      ${escapeHtml(c.description || "—")}
                    </div>
                  </td>
                  <td>${renderContestStatusBadge(c.status)}</td>
                  <td><span class="badge badge-neutral">${escapeHtml(c.visibility)}</span></td>
                  <td style="font-size:12px;color:var(--text-secondary);">
                    <div>${escapeHtml(formatDateTime(c.start_time))}</div>
                    <div>&rarr; ${escapeHtml(formatDateTime(c.end_time))}</div>
                  </td>
                  <td class="mono" style="font-size:12px;">${c.duration_minutes} min</td>
                  <td>
                    ${
                      c.is_active
                        ? `<span class="badge badge-success">Active</span>`
                        : `<span class="badge badge-danger">Inactive</span>`
                    }
                  </td>
                  <td style="text-align:right;">
                    <div class="admin-actions">
                      <button type="button" class="btn btn-secondary btn-sm" data-c-edit="${c.id}">Edit</button>
                      <button type="button" class="btn btn-secondary btn-sm" data-c-probs="${c.id}">Problems</button>
                      <button type="button" class="btn btn-secondary btn-sm" data-c-parts="${c.id}">Participants</button>
                      <a class="btn btn-ghost btn-sm" href="#/contests/${c.id}">Arena</a>
                      <button type="button" class="btn btn-danger-outline btn-sm" data-c-del="${c.id}">Delete</button>
                    </div>
                  </td>
                </tr>
              `
                )
                .join("")}
            </tbody>
          </table>
        </div>
      `;

      tableHost.querySelectorAll("[data-c-edit]").forEach((btn) => {
        btn.addEventListener("click", () => openContestFormModal(Number(btn.dataset.cEdit)));
      });

      tableHost.querySelectorAll("[data-c-probs]").forEach((btn) => {
        const cid = Number(btn.dataset.cProbs);
        const contest = state.contests.find((c) => c.id === cid);
        btn.addEventListener("click", () => openContestProblemsModal(contest));
      });

      tableHost.querySelectorAll("[data-c-parts]").forEach((btn) => {
        const cid = Number(btn.dataset.cParts);
        const contest = state.contests.find((c) => c.id === cid);
        btn.addEventListener("click", () => openContestParticipantsModal(contest));
      });

      tableHost.querySelectorAll("[data-c-del]").forEach((btn) => {
        const cid = Number(btn.dataset.cDel);
        const contest = state.contests.find((c) => c.id === cid);
        btn.addEventListener("click", () => {
          openConfirmModal({
            title: "Delete Contest",
            message: `Are you sure you want to delete contest "${
              contest?.title || `#${cid}`
            }"?`,
            confirmLabel: "Delete Contest",
            onConfirm: async () => {
              await adminApi.deleteContest(cid);
              state.contests = state.contests.filter((c) => c.id !== cid);
              showToast("Contest deleted", "success");
              renderShell();
            },
          });
        });
      });
    }

    host.querySelector("#admin-contest-search").addEventListener("input", (e) => {
      state.contestSearch = e.target.value;
      renderTable();
    });
    host.querySelector("#admin-contest-status").addEventListener("change", (e) => {
      state.contestStatusFilter = e.target.value;
      renderTable();
    });
    host.querySelector("#admin-contest-vis").addEventListener("change", (e) => {
      state.contestVisFilter = e.target.value;
      renderTable();
    });
    host.querySelector("#btn-tab-new-contest").addEventListener("click", () => {
      openContestFormModal(null);
    });

    renderTable();
  }

  async function openContestFormModal(contestId = null) {
    const isEdit = contestId !== null;
    let contest = null;

    if (isEdit) {
      openModal(
        "Edit Contest",
        `<div class="loading-center"><span class="spinner"></span> Loading contest details...</div>`,
        { size: "lg" }
      );
      try {
        contest = await contestsApi.getById(contestId);
      } catch (err) {
        closeModal();
        showToast(err?.message || "Could not load contest", "error");
        return;
      }
    }

    const defaults = defaultContestWindow();
    const startValue = contest ? toLocalDateTimeInput(contest.start_time) : defaults.startLocal;
    const endValue = contest ? toLocalDateTimeInput(contest.end_time) : defaults.endLocal;
    const durationValue = contest ? contest.duration_minutes : defaults.durationMinutes;

    const body = document.createElement("form");
    body.innerHTML = `
      <div id="contest-form-error" class="alert alert-danger hidden"></div>

      <div class="form-grid-2">
        <div class="form-group">
          <label class="form-label" for="cf-title">Contest Title *</label>
          <input id="cf-title" name="title" class="input" type="text" maxlength="255" required
            placeholder="e.g. Weekly Round #12" value="${escapeHtml(contest?.title || "")}" />
        </div>
        <div class="form-group">
          <label class="form-label" for="cf-visibility">Visibility *</label>
          <select id="cf-visibility" name="visibility" class="select">
            <option value="PUBLIC" ${
              (contest?.visibility || "PUBLIC") === "PUBLIC" ? "selected" : ""
            }>PUBLIC</option>
            <option value="PRIVATE" ${
              contest?.visibility === "PRIVATE" ? "selected" : ""
            }>PRIVATE</option>
          </select>
        </div>
      </div>

      <div class="form-group">
        <label class="form-label" for="cf-desc">Description</label>
        <textarea id="cf-desc" name="description" class="textarea" rows="3" maxlength="1000"
          placeholder="Rules, scoring notes, and contest overview...">${escapeHtml(
            contest?.description || ""
          )}</textarea>
      </div>

      <div class="form-grid-3">
        <div class="form-group">
          <label class="form-label" for="cf-start">Start Time (Local) *</label>
          <input id="cf-start" name="start_time" class="input" type="datetime-local" required
            value="${escapeHtml(startValue)}" />
        </div>
        <div class="form-group">
          <label class="form-label" for="cf-end">End Time (Local) *</label>
          <input id="cf-end" name="end_time" class="input" type="datetime-local" required
            value="${escapeHtml(endValue)}" />
        </div>
        <div class="form-group">
          <label class="form-label" for="cf-duration">Duration (Minutes) *</label>
          <input id="cf-duration" name="duration_minutes" class="input mono" type="number" min="1" required
            value="${durationValue}" />
        </div>
      </div>
      <div class="form-hint" style="margin-top:-6px;margin-bottom:14px;">
        Note: The backend enforces that end time is after start time and contests do not overlap existing contest windows.
      </div>

      ${
        isEdit
          ? `
        <div class="form-group">
          <label class="checkbox-row">
            <input id="cf-active" name="is_active" type="checkbox" ${
              contest?.is_active ? "checked" : ""
            } />
            <span>Contest is active</span>
          </label>
        </div>
      `
          : ""
      }

      <div class="modal-footer">
        <button type="button" class="btn btn-secondary" data-action="cancel">Cancel</button>
        <button type="submit" class="btn btn-primary" id="cf-submit">
          ${isEdit ? "Save Changes" : "Create Contest"}
        </button>
      </div>
    `;

    const startInput = body.querySelector("#cf-start");
    const endInput = body.querySelector("#cf-end");
    const durInput = body.querySelector("#cf-duration");
    let durationEdited = isEdit;

    durInput.addEventListener("input", () => {
      durationEdited = true;
    });

    function syncDuration() {
      if (durationEdited) return;
      const startMs = new Date(startInput.value).getTime();
      const endMs = new Date(endInput.value).getTime();
      if (!Number.isNaN(startMs) && !Number.isNaN(endMs) && endMs > startMs) {
        durInput.value = Math.round((endMs - startMs) / 60000);
      }
    }

    startInput.addEventListener("change", syncDuration);
    endInput.addEventListener("change", syncDuration);

    body.querySelector('[data-action="cancel"]').addEventListener("click", closeModal);

    body.addEventListener("submit", async (e) => {
      e.preventDefault();
      const errEl = body.querySelector("#contest-form-error");
      const submitBtn = body.querySelector("#cf-submit");
      errEl.classList.add("hidden");

      const startIso = fromLocalDateTimeInput(startInput.value);
      const endIso = fromLocalDateTimeInput(endInput.value);
      if (!startIso || !endIso) {
        errEl.textContent = "Please provide valid start and end timestamps.";
        errEl.classList.remove("hidden");
        return;
      }
      if (new Date(endIso) <= new Date(startIso)) {
        errEl.textContent = "End time must be after start time.";
        errEl.classList.remove("hidden");
        return;
      }

      const payload = {
        title: body.title.value.trim(),
        description: body.description.value.trim() || null,
        visibility: body.visibility.value,
        start_time: startIso,
        end_time: endIso,
        duration_minutes: Number(body.duration_minutes.value),
      };
      if (isEdit && body.is_active) {
        payload.is_active = body.is_active.checked;
      }

      submitBtn.disabled = true;
      submitBtn.textContent = isEdit ? "Saving..." : "Creating...";

      try {
        const saved = isEdit
          ? await adminApi.updateContest(contestId, payload)
          : await adminApi.createContest(payload);

        state.contests = await contestsApi.list(0, 100);
        closeModal();
        renderShell();
        showToast(
          isEdit ? `Updated contest "${saved.title}"` : `Created contest "${saved.title}"`,
          "success"
        );
      } catch (err) {
        errEl.textContent = err?.message || "Failed to save contest.";
        errEl.classList.remove("hidden");
        submitBtn.disabled = false;
        submitBtn.textContent = isEdit ? "Save Changes" : "Create Contest";
      }
    });

    openModal(
      isEdit ? `Edit Contest #${contestId}` : "Create New Contest",
      body,
      { size: "lg" }
    );
  }

  async function openContestProblemsModal(contest) {
    if (!contest) return;

    const host = document.createElement("div");

    async function refresh() {
      host.innerHTML = `<div class="loading-center"><span class="spinner"></span> Loading contest problems...</div>`;
      let attached = [];
      try {
        attached = await contestsApi.problems(contest.id);
      } catch (err) {
        host.innerHTML = `<div class="alert alert-danger">${escapeHtml(
          err?.message || "Failed to fetch contest problems"
        )}</div>`;
        return;
      }

      const attachedIds = new Set(attached.map((p) => p.id));
      const available = state.problems.filter((p) => !attachedIds.has(p.id));

      host.innerHTML = `
        <form id="cp-add-form" class="toolbar" style="margin-bottom:16px;">
          <select id="cp-problem-select" class="select" style="flex:1;min-width:240px;" ${
            available.length === 0 ? "disabled" : ""
          }>
            ${
              available.length === 0
                ? `<option value="">All platform problems are already in this contest</option>`
                : available
                    .map(
                      (p) =>
                        `<option value="${p.id}">#${p.id} — ${escapeHtml(p.title)} (${escapeHtml(
                          p.difficulty
                        )})</option>`
                    )
                    .join("")
            }
          </select>
          <button type="submit" class="btn btn-primary" ${available.length === 0 ? "disabled" : ""}>
            + Add Problem
          </button>
        </form>

        <div id="cp-error" class="alert alert-danger hidden"></div>

        ${
          attached.length === 0
            ? `<div class="card empty-state"><h3>No problems assigned</h3><p>Select a problem above to include it in this contest.</p></div>`
            : `
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Title</th>
                  <th>Difficulty</th>
                  <th>Visibility</th>
                  <th style="text-align:right;">Actions</th>
                </tr>
              </thead>
              <tbody>
                ${attached
                  .map(
                    (p) => `
                  <tr>
                    <td class="mono">#${p.id}</td>
                    <td>
                      <div style="font-weight:600;">${escapeHtml(p.title)}</div>
                      <div class="mono" style="font-size:12px;color:var(--text-muted);">${escapeHtml(
                        p.slug
                      )}</div>
                    </td>
                    <td>${renderDifficultyBadge(p.difficulty)}</td>
                    <td>
                      ${
                        p.is_public
                          ? `<span class="badge badge-success">Public</span>`
                          : `<span class="badge badge-neutral">Draft</span>`
                      }
                    </td>
                    <td style="text-align:right;">
                      <div class="admin-actions">
                        <a class="btn btn-ghost btn-sm" href="#/problems/${encodeURIComponent(
                          p.slug
                        )}?contestId=${contest.id}" data-cp-open>Open</a>
                        <button type="button" class="btn btn-danger-outline btn-sm" data-cp-remove="${
                          p.id
                        }">Remove</button>
                      </div>
                    </td>
                  </tr>
                `
                  )
                  .join("")}
              </tbody>
            </table>
          </div>
        `
        }
      `;

      host.querySelector("#cp-add-form")?.addEventListener("submit", async (e) => {
        e.preventDefault();
        const select = host.querySelector("#cp-problem-select");
        const errEl = host.querySelector("#cp-error");
        if (!select?.value) return;
        errEl.classList.add("hidden");
        try {
          await adminApi.addContestProblem(contest.id, Number(select.value));
          showToast("Problem added to contest", "success");
          await refresh();
        } catch (err) {
          errEl.textContent = err?.message || "Failed to add problem";
          errEl.classList.remove("hidden");
        }
      });

      host.querySelectorAll("[data-cp-open]").forEach((link) => {
        link.addEventListener("click", () => closeModal());
      });

      host.querySelectorAll("[data-cp-remove]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const pid = Number(btn.dataset.cpRemove);
          btn.disabled = true;
          btn.textContent = "Removing...";
          try {
            await adminApi.removeContestProblem(contest.id, pid);
            showToast("Problem removed from contest", "success");
            await refresh();
          } catch (err) {
            showToast(err?.message || "Failed to remove problem", "error");
            btn.disabled = false;
            btn.textContent = "Remove";
          }
        });
      });
    }

    openModal(`Contest Problems — ${contest.title}`, host, { size: "lg" });
    await refresh();
  }

  async function openContestParticipantsModal(contest) {
    if (!contest) return;

    const host = document.createElement("div");
    host.innerHTML = `<div class="loading-center"><span class="spinner"></span> Loading participants...</div>`;
    openModal(`Participants — ${contest.title}`, host, { size: "lg" });

    try {
      const participants = await adminApi.listContestParticipants(contest.id);
      if (participants.length === 0) {
        host.innerHTML = `
          <div class="card empty-state">
            <h3>No registered participants yet</h3>
            <p>Users who register for this contest will appear here.</p>
          </div>
        `;
        return;
      }

      host.innerHTML = `
        <div style="margin-bottom:12px;">
          <span class="badge badge-accent">${participants.length} registered</span>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>User ID</th>
                <th>Name</th>
                <th>Email</th>
                <th>Role</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              ${participants
                .map(
                  (u) => `
                <tr>
                  <td class="mono">#${u.id}</td>
                  <td style="font-weight:600;">${escapeHtml(u.full_name)}</td>
                  <td style="color:var(--text-secondary);">${escapeHtml(u.email)}</td>
                  <td>
                    ${
                      u.is_admin
                        ? `<span class="badge badge-accent">Admin</span>`
                        : `<span class="badge badge-neutral">User</span>`
                    }
                  </td>
                  <td>
                    ${
                      u.is_active
                        ? `<span class="badge badge-success">Active</span>`
                        : `<span class="badge badge-danger">Inactive</span>`
                    }
                  </td>
                </tr>
              `
                )
                .join("")}
            </tbody>
          </table>
        </div>
      `;
    } catch (err) {
      host.innerHTML = `<div class="alert alert-danger">${escapeHtml(
        err?.message || "Failed to load participants."
      )}</div>`;
    }
  }

  /* ==================== SUBMISSIONS & JUDGE ==================== */

  function renderSubmissionsTab(host) {
    const problemMap = new Map(state.problems.map((p) => [p.id, p]));
    const userMap = new Map(state.users.map((u) => [u.id, u]));

    host.innerHTML = `
      <div class="toolbar">
        <select id="admin-sub-problem" class="select" style="min-width:220px;">
          <option value="ALL" ${state.submissionProblemFilter === "ALL" ? "selected" : ""}>
            All Problems (Global Feed)
          </option>
          ${state.problems
            .map(
              (p) =>
                `<option value="${p.id}" ${
                  String(state.submissionProblemFilter) === String(p.id) ? "selected" : ""
                }>#${p.id} — ${escapeHtml(p.title)}</option>`
            )
            .join("")}
        </select>

        <select id="admin-sub-lang" class="select">
          <option value="ALL">All Languages</option>
          <option value="python" ${state.submissionLangFilter === "python" ? "selected" : ""}>Python 3</option>
          <option value="cpp" ${state.submissionLangFilter === "cpp" ? "selected" : ""}>C++ (g++)</option>
          <option value="java" ${state.submissionLangFilter === "java" ? "selected" : ""}>Java</option>
        </select>

        <select id="admin-sub-verdict" class="select">
          <option value="ALL">All Verdicts</option>
          <option value="ACCEPTED" ${state.submissionVerdictFilter === "ACCEPTED" ? "selected" : ""}>Accepted</option>
          <option value="WRONG_ANSWER" ${state.submissionVerdictFilter === "WRONG_ANSWER" ? "selected" : ""}>Wrong Answer</option>
          <option value="TIME_LIMIT_EXCEEDED" ${state.submissionVerdictFilter === "TIME_LIMIT_EXCEEDED" ? "selected" : ""}>Time Limit Exceeded</option>
          <option value="MEMORY_LIMIT_EXCEEDED" ${state.submissionVerdictFilter === "MEMORY_LIMIT_EXCEEDED" ? "selected" : ""}>Memory Limit Exceeded</option>
          <option value="RUNTIME_ERROR" ${state.submissionVerdictFilter === "RUNTIME_ERROR" ? "selected" : ""}>Runtime Error</option>
          <option value="COMPILATION_ERROR" ${state.submissionVerdictFilter === "COMPILATION_ERROR" ? "selected" : ""}>Compilation Error</option>
          <option value="INTERNAL_ERROR" ${state.submissionVerdictFilter === "INTERNAL_ERROR" ? "selected" : ""}>Internal Error</option>
        </select>
      </div>
      <div id="admin-submissions-table"></div>
    `;

    const tableHost = host.querySelector("#admin-submissions-table");

    function renderTable() {
      const filtered = state.submissions.filter((s) => {
        const matchLang =
          state.submissionLangFilter === "ALL" || s.language === state.submissionLangFilter;
        const matchVerdict =
          state.submissionVerdictFilter === "ALL" || s.verdict === state.submissionVerdictFilter;
        return matchLang && matchVerdict;
      });

      if (filtered.length === 0) {
        tableHost.innerHTML = `
          <div class="card empty-state">
            <h3>No submissions found</h3>
            <p>Adjust your problem, language, or verdict filters.</p>
          </div>
        `;
        return;
      }

      tableHost.innerHTML = `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>User</th>
                <th>Problem</th>
                <th>Language</th>
                <th>Verdict</th>
                <th>Metrics</th>
                <th>Submitted</th>
                <th style="text-align:right;">Actions</th>
              </tr>
            </thead>
            <tbody>
              ${filtered
                .map((sub) => {
                  const user = userMap.get(sub.user_id);
                  const prob = problemMap.get(sub.problem_id);
                  const metrics =
                    sub.execution_time_ms !== null && sub.execution_time_ms !== undefined
                      ? `${sub.execution_time_ms} ms · ${sub.memory_used_kb ?? 0} KB`
                      : "—";
                  return `
                    <tr>
                      <td class="mono">#${sub.id}</td>
                      <td>
                        <div style="font-weight:500;">${escapeHtml(
                          user ? user.full_name : `User #${sub.user_id}`
                        )}</div>
                        <div class="mono" style="font-size:11.5px;color:var(--text-muted);">#${
                          sub.user_id
                        }</div>
                      </td>
                      <td>
                        <div style="font-weight:500;">${escapeHtml(
                          prob ? prob.title : `Problem #${sub.problem_id}`
                        )}</div>
                        ${
                          sub.contest_id
                            ? `<span class="badge badge-accent">Contest #${sub.contest_id}</span>`
                            : ""
                        }
                      </td>
                      <td>${escapeHtml(formatLanguageLabel(sub.language))}</td>
                      <td>${renderVerdictBadge(sub.status, sub.verdict)}</td>
                      <td class="mono" style="font-size:12px;color:var(--text-secondary);">${metrics}</td>
                      <td style="font-size:12px;color:var(--text-secondary);">${escapeHtml(
                        formatDateTime(sub.submitted_at)
                      )}</td>
                      <td style="text-align:right;">
                        <div class="admin-actions">
                          <button type="button" class="btn btn-secondary btn-sm" data-sub-view="${
                            sub.id
                          }">Inspect</button>
                          <button type="button" class="btn btn-primary btn-sm" data-sub-judge="${
                            sub.id
                          }">Re-Judge</button>
                        </div>
                      </td>
                    </tr>
                  `;
                })
                .join("")}
            </tbody>
          </table>
        </div>
      `;

      tableHost.querySelectorAll("[data-sub-view]").forEach((btn) => {
        btn.addEventListener("click", () => openSubmissionInspectModal(Number(btn.dataset.subView)));
      });

      tableHost.querySelectorAll("[data-sub-judge]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const subId = Number(btn.dataset.subJudge);
          btn.disabled = true;
          btn.textContent = "Judging...";
          try {
            const updated = await adminApi.judgeSubmission(subId);
            state.submissions = state.submissions.map((s) => (s.id === subId ? updated : s));
            showToast(`Submission #${subId}: ${updated.verdict || updated.status}`, "info");
            renderTable();
          } catch (err) {
            showToast(err?.message || "Judge trigger failed", "error");
            btn.disabled = false;
            btn.textContent = "Re-Judge";
          }
        });
      });
    }

    host.querySelector("#admin-sub-problem").addEventListener("change", async (e) => {
      state.submissionProblemFilter = e.target.value;
      tableHost.innerHTML = `<div class="loading-center"><span class="spinner"></span> Loading submissions...</div>`;
      try {
        state.submissions =
          state.submissionProblemFilter === "ALL"
            ? await adminApi.listSubmissions(0, 100)
            : await adminApi.listProblemSubmissions(state.submissionProblemFilter, 0, 100);
        renderTable();
      } catch (err) {
        showToast(err?.message || "Failed to load submissions", "error");
      }
    });

    host.querySelector("#admin-sub-lang").addEventListener("change", (e) => {
      state.submissionLangFilter = e.target.value;
      renderTable();
    });

    host.querySelector("#admin-sub-verdict").addEventListener("change", (e) => {
      state.submissionVerdictFilter = e.target.value;
      renderTable();
    });

    renderTable();
  }

  async function openSubmissionInspectModal(submissionId) {
    const body = document.createElement("div");
    body.innerHTML = `<div class="loading-center"><span class="spinner"></span> Loading submission...</div>`;
    openModal(`Submission #${submissionId}`, body, { size: "lg" });

    async function renderDetail() {
      try {
        const detail = await submissionsApi.getById(submissionId);
        const prob = state.problems.find((p) => p.id === detail.problem_id);
        const user = state.users.find((u) => u.id === detail.user_id);

        body.innerHTML = `
          <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin-bottom:14px;">
            ${renderVerdictBadge(detail.status, detail.verdict)}
            <span class="badge badge-neutral">${escapeHtml(formatLanguageLabel(detail.language))}</span>
            <span class="badge badge-neutral">${escapeHtml(
              user ? user.full_name : `User #${detail.user_id}`
            )}</span>
            <span class="mono" style="font-size:12px;color:var(--text-secondary);">
              ${detail.execution_time_ms ?? 0} ms &middot; ${detail.memory_used_kb ?? 0} KB
            </span>
            <span style="font-size:12px;color:var(--text-muted);">${escapeHtml(
              formatDateTime(detail.submitted_at)
            )}</span>
          </div>

          ${
            detail.compiler_output
              ? `<div style="margin-bottom:14px;">
                  <strong style="font-size:12px;">Compiler / Runtime Output</strong>
                  <pre class="compiler-log" style="margin-top:6px;">${escapeHtml(
                    detail.compiler_output
                  )}</pre>
                </div>`
              : ""
          }

          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;gap:8px;flex-wrap:wrap;">
            <strong style="font-size:12px;">Source Code (${escapeHtml(
              prob ? prob.title : `Problem #${detail.problem_id}`
            )})</strong>
            <div style="display:flex;gap:8px;">
              <button type="button" class="btn btn-secondary btn-sm" id="inspect-copy">Copy Code</button>
              <button type="button" class="btn btn-primary btn-sm" id="inspect-rejudge">Re-Judge Now</button>
            </div>
          </div>
          <pre class="code-viewer">${escapeHtml(detail.source_code)}</pre>
        `;

        body.querySelector("#inspect-copy").addEventListener("click", (e) => {
          copyToClipboard(detail.source_code, e.currentTarget);
        });

        body.querySelector("#inspect-rejudge").addEventListener("click", async (e) => {
          const btn = e.currentTarget;
          btn.disabled = true;
          btn.textContent = "Judging...";
          try {
            const updated = await adminApi.judgeSubmission(submissionId);
            state.submissions = state.submissions.map((s) =>
              s.id === submissionId ? updated : s
            );
            showToast(`Re-judged #${submissionId}: ${updated.verdict || updated.status}`, "info");
            await renderDetail();
            if (activeTab === "submissions") renderShell();
          } catch (err) {
            showToast(err?.message || "Re-judge failed", "error");
            btn.disabled = false;
            btn.textContent = "Re-Judge Now";
          }
        });
      } catch (err) {
        body.innerHTML = `<div class="alert alert-danger">${escapeHtml(
          err?.message || "Could not load submission details."
        )}</div>`;
      }
    }

    await renderDetail();
  }

  /* ==================== USERS ==================== */

  function renderUsersTab(host) {
    host.innerHTML = `
      <div class="toolbar">
        <input id="admin-user-search" class="input input-search" type="search"
          placeholder="Search users by name or email..."
          value="${escapeHtml(state.userSearch)}" />
        <select id="admin-user-role" class="select">
          <option value="ALL">All Roles</option>
          <option value="ADMIN" ${state.userRoleFilter === "ADMIN" ? "selected" : ""}>Admins</option>
          <option value="USER" ${state.userRoleFilter === "USER" ? "selected" : ""}>Standard Users</option>
        </select>
        <select id="admin-user-status" class="select">
          <option value="ALL">All Statuses</option>
          <option value="ACTIVE" ${state.userStatusFilter === "ACTIVE" ? "selected" : ""}>Active</option>
          <option value="INACTIVE" ${state.userStatusFilter === "INACTIVE" ? "selected" : ""}>Inactive</option>
        </select>
      </div>
      <div id="admin-users-table"></div>
    `;

    const tableHost = host.querySelector("#admin-users-table");

    function renderTable() {
      const term = state.userSearch.trim().toLowerCase();
      const filtered = state.users.filter((u) => {
        const matchSearch =
          !term ||
          u.full_name.toLowerCase().includes(term) ||
          u.email.toLowerCase().includes(term);
        const matchRole =
          state.userRoleFilter === "ALL" ||
          (state.userRoleFilter === "ADMIN" && u.is_admin) ||
          (state.userRoleFilter === "USER" && !u.is_admin);
        const matchStatus =
          state.userStatusFilter === "ALL" ||
          (state.userStatusFilter === "ACTIVE" && u.is_active) ||
          (state.userStatusFilter === "INACTIVE" && !u.is_active);
        return matchSearch && matchRole && matchStatus;
      });

      if (filtered.length === 0) {
        tableHost.innerHTML = `
          <div class="card empty-state">
            <h3>No users found</h3>
            <p>Try adjusting your search query or filters.</p>
          </div>
        `;
        return;
      }

      tableHost.innerHTML = `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Full Name</th>
                <th>Email</th>
                <th>Role</th>
                <th>Status</th>
                <th>Joined</th>
              </tr>
            </thead>
            <tbody>
              ${filtered
                .map(
                  (u) => `
                <tr>
                  <td class="mono">#${u.id}</td>
                  <td style="font-weight:600;">${escapeHtml(u.full_name)}</td>
                  <td style="color:var(--text-secondary);">${escapeHtml(u.email)}</td>
                  <td>
                    ${
                      u.is_admin
                        ? `<span class="badge badge-accent">Admin</span>`
                        : `<span class="badge badge-neutral">User</span>`
                    }
                  </td>
                  <td>
                    ${
                      u.is_active
                        ? `<span class="badge badge-success">Active</span>`
                        : `<span class="badge badge-danger">Inactive</span>`
                    }
                  </td>
                  <td style="font-size:12px;color:var(--text-secondary);">${escapeHtml(
                    formatDateTime(u.created_at)
                  )}</td>
                </tr>
              `
                )
                .join("")}
            </tbody>
          </table>
        </div>
      `;
    }

    host.querySelector("#admin-user-search").addEventListener("input", (e) => {
      state.userSearch = e.target.value;
      renderTable();
    });
    host.querySelector("#admin-user-role").addEventListener("change", (e) => {
      state.userRoleFilter = e.target.value;
      renderTable();
    });
    host.querySelector("#admin-user-status").addEventListener("change", (e) => {
      state.userStatusFilter = e.target.value;
      renderTable();
    });

    renderTable();
  }

  renderShell();
}
