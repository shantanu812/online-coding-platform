import { problemsApi, submissionsApi } from "../api.js";
import { escapeHtml, renderDifficultyBadge } from "../components.js";
import { navigate } from "../router.js";
import { store } from "../store.js";

export async function renderProblemsView(container) {
  container.innerHTML = `
    <div class="page-container">
      <div class="loading-center"><span class="spinner"></span> Loading problem catalog...</div>
    </div>
  `;

  try {
    const [problems, mySubmissions] = await Promise.all([
      problemsApi.list(0, 100),
      submissionsApi.mySubmissions(0, 100).catch(() => []),
    ]);

    const solvedIds = new Set(
      mySubmissions.filter((s) => s.verdict === "ACCEPTED").map((s) => s.problem_id)
    );
    store.setSolvedProblemIds(solvedIds);

    let searchTerm = "";
    let difficultyFilter = "ALL";
    let statusFilter = "ALL";

    const easyCount = problems.filter((p) => p.difficulty === "Easy").length;
    const mediumCount = problems.filter((p) => p.difficulty === "Medium").length;
    const hardCount = problems.filter((p) => p.difficulty === "Hard").length;
    const solvedCount = problems.filter((p) => solvedIds.has(p.id)).length;

    container.innerHTML = `
      <section class="page-container">
        <div class="page-header">
          <div>
            <h1 class="page-title">Problem Set</h1>
            <p class="page-subtitle">Sharpen your algorithms across Python, C++, and Java.</p>
          </div>
        </div>

        <div class="stats-grid">
          <div class="stat-card">
            <div class="stat-label">Total Problems</div>
            <div class="stat-value">${problems.length}</div>
          </div>
          <div class="stat-card">
            <div class="stat-label">Solved by You</div>
            <div class="stat-value" style="color: var(--success);">${solvedCount}</div>
          </div>
          <div class="stat-card">
            <div class="stat-label">Easy / Medium / Hard</div>
            <div class="stat-value" style="font-size: 17px;">${easyCount} / ${mediumCount} / ${hardCount}</div>
          </div>
        </div>

        <div class="toolbar">
          <input id="problem-search" class="input input-search" type="search" placeholder="Search by title or slug..." />
          <select id="problem-difficulty" class="select" aria-label="Filter by difficulty">
            <option value="ALL">All Difficulties</option>
            <option value="Easy">Easy</option>
            <option value="Medium">Medium</option>
            <option value="Hard">Hard</option>
          </select>
          <select id="problem-status" class="select" aria-label="Filter by status">
            <option value="ALL">All Statuses</option>
            <option value="SOLVED">Solved</option>
            <option value="UNSOLVED">Unsolved</option>
          </select>
        </div>

        <div id="problems-table-host"></div>
      </section>
    `;

    const tableHost = container.querySelector("#problems-table-host");

    function renderTable() {
      const filtered = problems.filter((p) => {
        const matchesSearch =
          !searchTerm ||
          p.title.toLowerCase().includes(searchTerm) ||
          p.slug.toLowerCase().includes(searchTerm);
        const matchesDiff =
          difficultyFilter === "ALL" || p.difficulty === difficultyFilter;
        const isSolved = solvedIds.has(p.id);
        const matchesStatus =
          statusFilter === "ALL" ||
          (statusFilter === "SOLVED" && isSolved) ||
          (statusFilter === "UNSOLVED" && !isSolved);
        return matchesSearch && matchesDiff && matchesStatus;
      });

      if (filtered.length === 0) {
        tableHost.innerHTML = `
          <div class="card empty-state">
            <h3>No matching problems</h3>
            <p>Try clearing your search query or adjusting the difficulty filter.</p>
          </div>
        `;
        return;
      }

      tableHost.innerHTML = `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Status</th>
                <th>Title</th>
                <th>Difficulty</th>
                <th>Limits</th>
                <th>Visibility</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              ${filtered
                .map((p) => {
                  const isSolved = solvedIds.has(p.id);
                  return `
                    <tr class="clickable" data-slug="${escapeHtml(p.slug)}">
                      <td>
                        ${
                          isSolved
                            ? '<span class="badge badge-success">Solved</span>'
                            : '<span class="badge badge-neutral">Unsolved</span>'
                        }
                      </td>
                      <td>
                        <div style="font-weight: 600;">${escapeHtml(p.title)}</div>
                        <div class="mono" style="font-size: 12px; color: var(--text-muted);">${escapeHtml(p.slug)}</div>
                      </td>
                      <td>${renderDifficultyBadge(p.difficulty)}</td>
                      <td class="mono" style="font-size: 12.5px; color: var(--text-secondary);">
                        ${p.time_limit_ms} ms &middot; ${p.memory_limit_mb} MB
                      </td>
                      <td>
                        ${
                          p.is_public
                            ? '<span class="badge badge-info">Public</span>'
                            : '<span class="badge badge-neutral">Private</span>'
                        }
                      </td>
                      <td style="text-align: right;">
                        <a class="btn btn-secondary btn-sm" href="#/problems/${encodeURIComponent(p.slug)}">Solve</a>
                      </td>
                    </tr>
                  `;
                })
                .join("")}
            </tbody>
          </table>
        </div>
      `;

      tableHost.querySelectorAll("tr[data-slug]").forEach((row) => {
        row.addEventListener("click", (event) => {
          if (event.target.closest("a")) return;
          navigate(`#/problems/${encodeURIComponent(row.dataset.slug)}`);
        });
      });
    }

    container.querySelector("#problem-search").addEventListener("input", (e) => {
      searchTerm = e.target.value.trim().toLowerCase();
      renderTable();
    });
    container.querySelector("#problem-difficulty").addEventListener("change", (e) => {
      difficultyFilter = e.target.value;
      renderTable();
    });
    container.querySelector("#problem-status").addEventListener("change", (e) => {
      statusFilter = e.target.value;
      renderTable();
    });

    renderTable();
  } catch (err) {
    container.innerHTML = `
      <div class="page-container">
        <div class="alert alert-danger">Failed to load problems: ${escapeHtml(err.message)}</div>
      </div>
    `;
  }
}
