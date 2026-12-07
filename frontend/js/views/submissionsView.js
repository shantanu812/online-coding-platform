import { problemsApi, submissionsApi } from "../api.js";
import {
  copyToClipboard,
  escapeHtml,
  formatDateTime,
  formatLanguageLabel,
  openModal,
  renderVerdictBadge,
  showToast,
} from "../components.js";

export async function renderSubmissionsView(container) {
  container.innerHTML = `
    <div class="page-container">
      <div class="loading-center"><span class="spinner"></span> Loading submission history...</div>
    </div>
  `;

  try {
    const [submissions, problems] = await Promise.all([
      submissionsApi.mySubmissions(0, 100),
      problemsApi.list(0, 100).catch(() => []),
    ]);

    const problemMap = new Map(problems.map((p) => [p.id, p]));
    let langFilter = "ALL";
    let verdictFilter = "ALL";

    container.innerHTML = `
      <section class="page-container">
        <div class="page-header">
          <div>
            <h1 class="page-title">My Submissions</h1>
            <p class="page-subtitle">Review your verdicts, execution metrics, and submitted source code.</p>
          </div>
          <button id="btn-refresh-subs" class="btn btn-secondary">Refresh</button>
        </div>

        <div class="toolbar">
          <select id="filter-lang" class="select" aria-label="Filter by language">
            <option value="ALL">All Languages</option>
            <option value="python">Python 3</option>
            <option value="cpp">C++ (g++)</option>
            <option value="java">Java</option>
          </select>
          <select id="filter-verdict" class="select" aria-label="Filter by verdict">
            <option value="ALL">All Verdicts</option>
            <option value="ACCEPTED">Accepted</option>
            <option value="WRONG_ANSWER">Wrong Answer</option>
            <option value="TIME_LIMIT_EXCEEDED">Time Limit Exceeded</option>
            <option value="MEMORY_LIMIT_EXCEEDED">Memory Limit Exceeded</option>
            <option value="RUNTIME_ERROR">Runtime Error</option>
            <option value="COMPILATION_ERROR">Compilation Error</option>
            <option value="INTERNAL_ERROR">Internal Error</option>
          </select>
        </div>

        <div id="submissions-table-host"></div>
      </section>
    `;

    const tableHost = container.querySelector("#submissions-table-host");

    function renderTable() {
      const filtered = submissions.filter((sub) => {
        const matchLang = langFilter === "ALL" || sub.language === langFilter;
        const matchVerdict = verdictFilter === "ALL" || sub.verdict === verdictFilter;
        return matchLang && matchVerdict;
      });

      if (filtered.length === 0) {
        tableHost.innerHTML = `
          <div class="card empty-state">
            <h3>No submissions found</h3>
            <p>Head to the <a href="#/problems" style="color:var(--accent-text);text-decoration:underline;">Problem Set</a> to submit your first solution.</p>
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
                <th>Problem</th>
                <th>Language</th>
                <th>Verdict</th>
                <th>Metrics</th>
                <th>Submitted At</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              ${filtered
                .map((sub) => {
                  const prob = problemMap.get(sub.problem_id);
                  const probLabel = prob ? prob.title : `Problem #${sub.problem_id}`;
                  const metrics =
                    sub.execution_time_ms !== null && sub.execution_time_ms !== undefined
                      ? `${sub.execution_time_ms} ms · ${sub.memory_used_kb ?? 0} KB`
                      : "—";
                  return `
                    <tr class="clickable" data-sub-id="${sub.id}">
                      <td class="mono">#${sub.id}</td>
                      <td>
                        <div style="font-weight:600;">${escapeHtml(probLabel)}</div>
                        ${sub.contest_id ? `<span class="badge badge-accent">Contest #${sub.contest_id}</span>` : ""}
                      </td>
                      <td>${escapeHtml(formatLanguageLabel(sub.language))}</td>
                      <td>${renderVerdictBadge(sub.status, sub.verdict)}</td>
                      <td class="mono" style="font-size:12px;color:var(--text-secondary);">${metrics}</td>
                      <td style="font-size:12.5px;color:var(--text-secondary);">${escapeHtml(formatDateTime(sub.submitted_at))}</td>
                      <td style="text-align:right;">
                        <button type="button" class="btn btn-secondary btn-sm">View</button>
                      </td>
                    </tr>
                  `;
                })
                .join("")}
            </tbody>
          </table>
        </div>
      `;

      tableHost.querySelectorAll("tr[data-sub-id]").forEach((row) => {
        row.addEventListener("click", async () => {
          try {
            const detail = await submissionsApi.getById(row.dataset.subId);
            const prob = problemMap.get(detail.problem_id);
            const body = document.createElement("div");
            body.innerHTML = `
              <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin-bottom:14px;">
                ${renderVerdictBadge(detail.status, detail.verdict)}
                <span class="badge badge-neutral">${escapeHtml(formatLanguageLabel(detail.language))}</span>
                <span class="mono" style="font-size:12px;color:var(--text-secondary);">
                  ${detail.execution_time_ms ?? 0} ms &middot; ${detail.memory_used_kb ?? 0} KB
                </span>
                <span style="font-size:12px;color:var(--text-muted);">${escapeHtml(formatDateTime(detail.submitted_at))}</span>
              </div>
              ${
                detail.compiler_output
                  ? `<div style="margin-bottom:14px;"><strong style="font-size:12px;">Compiler / Runtime Output</strong><pre class="compiler-log" style="margin-top:6px;">${escapeHtml(detail.compiler_output)}</pre></div>`
                  : ""
              }
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;gap:8px;">
                <strong style="font-size:12px;">Source Code</strong>
                <div style="display:flex;gap:8px;">
                  <button type="button" class="btn btn-secondary btn-sm" id="copy-sub-code">Copy Code</button>
                  ${
                    prob
                      ? `<a class="btn btn-primary btn-sm" href="#/problems/${encodeURIComponent(prob.slug)}${detail.contest_id ? `?contestId=${detail.contest_id}` : ""}">Open Problem</a>`
                      : ""
                  }
                </div>
              </div>
              <pre class="code-viewer">${escapeHtml(detail.source_code)}</pre>
            `;
            body.querySelector("#copy-sub-code").addEventListener("click", (e) => {
              copyToClipboard(detail.source_code, e.currentTarget);
            });
            openModal(
              `Submission #${detail.id} — ${prob ? prob.title : `Problem #${detail.problem_id}`}`,
              body
            );
          } catch (err) {
            showToast(err.message, "error");
          }
        });
      });
    }

    container.querySelector("#filter-lang").addEventListener("change", (e) => {
      langFilter = e.target.value;
      renderTable();
    });
    container.querySelector("#filter-verdict").addEventListener("change", (e) => {
      verdictFilter = e.target.value;
      renderTable();
    });
    container.querySelector("#btn-refresh-subs").addEventListener("click", () => {
      renderSubmissionsView(container);
    });

    renderTable();
  } catch (err) {
    container.innerHTML = `
      <div class="page-container">
        <div class="alert alert-danger">Failed to load submissions: ${escapeHtml(err.message)}</div>
      </div>
    `;
  }
}
