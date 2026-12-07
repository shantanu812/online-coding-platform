import { contestsApi } from "../api.js";
import {
  escapeHtml,
  formatCountdown,
  formatDateTime,
  renderContestStatusBadge,
  renderDifficultyBadge,
  showToast,
} from "../components.js";

export async function renderContestDetailView(container, { params }) {
  container.innerHTML = `
    <div class="page-container">
      <div class="loading-center"><span class="spinner"></span> Loading contest arena...</div>
    </div>
  `;

  let countdownInterval = null;
  let leaderboardRefreshInterval = null;

  function cleanup() {
    if (countdownInterval) clearInterval(countdownInterval);
    if (leaderboardRefreshInterval) clearInterval(leaderboardRefreshInterval);
  }

  try {
    const contestId = params.id;
    const [contest, problems] = await Promise.all([
      contestsApi.getById(contestId),
      contestsApi.problems(contestId).catch(() => []),
    ]);

    let activeTab = "problems";
    let autoRefresh = contest.status === "RUNNING";
    let isRegistered = false;

    container.innerHTML = `
      <section class="page-container">
        <div style="margin-bottom: 14px;">
          <a href="#/contests" class="btn btn-secondary btn-sm">&larr; All Contests</a>
        </div>

        <div class="card" style="margin-bottom: 22px;">
          <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-start;gap:14px;">
            <div>
              <div style="display:flex;align-items:center;gap:8px;margin-bottom:8px;">
                ${renderContestStatusBadge(contest.status)}
                <span class="badge badge-neutral">${escapeHtml(contest.visibility)}</span>
                <span id="contest-detail-timer" class="badge badge-accent mono"></span>
              </div>
              <h1 class="page-title">${escapeHtml(contest.title)}</h1>
              <p class="page-subtitle">${escapeHtml(contest.description || "")}</p>
            </div>
            <div style="display:flex;flex-direction:column;align-items:flex-end;gap:8px;">
              <div style="font-size:12.5px;color:var(--text-secondary);">
                ${escapeHtml(formatDateTime(contest.start_time))} &rarr; ${escapeHtml(formatDateTime(contest.end_time))}
              </div>
              ${
                contest.status === "UPCOMING"
                  ? `<button id="btn-detail-register" class="btn btn-primary">Register Now</button>`
                  : ""
              }
            </div>
          </div>
        </div>

        <div class="tabs">
          <button class="tab-btn active" data-detail-tab="problems">Problems (${problems.length})</button>
          <button class="tab-btn" data-detail-tab="leaderboard">Leaderboard</button>
        </div>

        <div id="contest-tab-host"></div>
      </section>
    `;

    const timerEl = container.querySelector("#contest-detail-timer");
    const updateTimer = () => {
      if (contest.status === "RUNNING") {
        timerEl.textContent = `Ends in ${formatCountdown(contest.end_time)}`;
      } else if (contest.status === "UPCOMING") {
        timerEl.textContent = `Starts in ${formatCountdown(contest.start_time)}`;
      } else {
        timerEl.textContent = `Duration: ${contest.duration_minutes}m`;
      }
    };
    updateTimer();
    countdownInterval = setInterval(updateTimer, 1000);

    const regBtn = container.querySelector("#btn-detail-register");
    if (regBtn) {
      regBtn.addEventListener("click", async () => {
        regBtn.disabled = true;
        regBtn.textContent = "Registering...";
        try {
          await contestsApi.register(contest.id);
          isRegistered = true;
          regBtn.textContent = "Registered";
          regBtn.className = "btn btn-success";
          showToast("Registered for contest!", "success");
        } catch (err) {
          if ((err.message || "").toLowerCase().includes("already registered")) {
            isRegistered = true;
            regBtn.textContent = "Registered";
            regBtn.className = "btn btn-success";
            showToast("Already registered.", "info");
          } else {
            regBtn.disabled = false;
            regBtn.textContent = "Register Now";
            showToast(err.message, "error");
          }
        }
      });
    }

    const tabHost = container.querySelector("#contest-tab-host");

    function renderProblemsTab() {
      if (problems.length === 0) {
        tabHost.innerHTML = `
          <div class="card empty-state">
            <h3>No problems assigned yet</h3>
            <p>${contest.status === "UPCOMING" ? "Problems will appear here once added for the round." : "This contest currently has no problems."}</p>
          </div>
        `;
        return;
      }

      tabHost.innerHTML = `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Problem</th>
                <th>Difficulty</th>
                <th>Limits</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              ${problems
                .map(
                  (p, index) => `
                <tr>
                  <td class="mono" style="font-weight:700;">${String.fromCharCode(65 + index)}</td>
                  <td>
                    <div style="font-weight:600;">${escapeHtml(p.title)}</div>
                    <div class="mono" style="font-size:12px;color:var(--text-muted);">${escapeHtml(p.slug)}</div>
                  </td>
                  <td>${renderDifficultyBadge(p.difficulty)}</td>
                  <td class="mono" style="font-size:12px;color:var(--text-secondary);">
                    ${p.time_limit_ms} ms &middot; ${p.memory_limit_mb} MB
                  </td>
                  <td style="text-align:right;">
                    <a class="btn btn-primary btn-sm" href="#/problems/${encodeURIComponent(p.slug)}?contestId=${contest.id}">
                      Solve
                    </a>
                  </td>
                </tr>
              `
                )
                .join("")}
            </tbody>
          </table>
        </div>
      `;
    }

    async function renderLeaderboardTab() {
      tabHost.innerHTML = `<div class="loading-center"><span class="spinner"></span> Loading standings...</div>`;
      try {
        const [lb, myEntry] = await Promise.all([
          contestsApi.leaderboard(contest.id),
          contestsApi.myLeaderboardEntry(contest.id).catch(() => null),
        ]);

        const problemCols = problems.length
          ? problems
          : (lb.leaderboard[0]?.problem_scores || []).map((ps, i) => ({
              id: ps.problem_id,
              label: String.fromCharCode(65 + i),
            }));

        tabHost.innerHTML = `
          ${
            myEntry
              ? `
            <div class="stats-grid">
              <div class="stat-card">
                <div class="stat-label">Your Rank</div>
                <div class="stat-value">#${myEntry.rank}</div>
              </div>
              <div class="stat-card">
                <div class="stat-label">Solved</div>
                <div class="stat-value" style="color:var(--success);">${myEntry.solved_problems}</div>
              </div>
              <div class="stat-card">
                <div class="stat-label">Total Penalty</div>
                <div class="stat-value">${myEntry.total_penalty}m</div>
              </div>
              <div class="stat-card">
                <div class="stat-label">Accepted / Total Subs</div>
                <div class="stat-value" style="font-size:18px;">${myEntry.statistics.accepted_submissions} / ${myEntry.statistics.total_submissions}</div>
              </div>
            </div>
          `
              : ""
          }

          <div class="toolbar" style="justify-content:space-between;">
            <div style="color:var(--text-secondary);font-size:13px;">
              Participants: <strong class="mono">${lb.participant_count}</strong>
            </div>
            <div style="display:flex;align-items:center;gap:10px;">
              <label style="display:inline-flex;align-items:center;gap:6px;font-size:13px;color:var(--text-secondary);cursor:pointer;">
                <input type="checkbox" id="lb-auto-refresh" ${autoRefresh ? "checked" : ""} />
                Auto-refresh (15s)
              </label>
              <button type="button" id="btn-refresh-lb" class="btn btn-secondary btn-sm">Refresh</button>
            </div>
          </div>

          ${
            lb.leaderboard.length === 0
              ? `<div class="card empty-state"><h3>No participants ranked yet</h3><p>Registered participants will appear here once the contest begins.</p></div>`
              : `
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Rank</th>
                    <th>Participant</th>
                    <th>Solved</th>
                    <th>Penalty</th>
                    ${problemCols
                      .map((p, i) => `<th class="mono">${escapeHtml(p.label || String.fromCharCode(65 + i))}</th>`)
                      .join("")}
                  </tr>
                </thead>
                <tbody>
                  ${lb.leaderboard
                    .map((entry) => {
                      const isMe = myEntry && entry.user_id === myEntry.user_id;
                      return `
                        <tr style="${isMe ? "background:var(--accent-soft);" : ""}">
                          <td class="mono" style="font-weight:700;">#${entry.rank}</td>
                          <td>
                            <div style="font-weight:600;">${escapeHtml(entry.full_name)} ${isMe ? '<span class="badge badge-accent">You</span>' : ""}</div>
                          </td>
                          <td class="mono" style="font-weight:700;">${entry.solved_problems}</td>
                          <td class="mono">${entry.total_penalty}</td>
                          ${entry.problem_scores
                            .map((ps) => {
                              if (ps.solved) {
                                const tries = ps.wrong_attempts > 0 ? `+${ps.wrong_attempts}` : "+";
                                return `<td class="lb-cell-solved">${tries}<div style="font-size:11px;color:var(--text-muted);">${ps.accepted_at_minutes ?? 0}m</div></td>`;
                              }
                              if (ps.wrong_attempts > 0) {
                                return `<td class="lb-cell-failed">-${ps.wrong_attempts}</td>`;
                              }
                              return `<td style="color:var(--text-muted);">—</td>`;
                            })
                            .join("")}
                        </tr>
                      `;
                    })
                    .join("")}
                </tbody>
              </table>
            </div>
          `
          }
        `;

        tabHost.querySelector("#btn-refresh-lb").addEventListener("click", renderLeaderboardTab);
        tabHost.querySelector("#lb-auto-refresh").addEventListener("change", (e) => {
          autoRefresh = e.target.checked;
        });
      } catch (err) {
        tabHost.innerHTML = `<div class="alert alert-info">${escapeHtml(err.message)}</div>`;
      }
    }

    container.querySelectorAll("[data-detail-tab]").forEach((tab) => {
      tab.addEventListener("click", () => {
        container.querySelectorAll("[data-detail-tab]").forEach((t) => t.classList.remove("active"));
        tab.classList.add("active");
        activeTab = tab.dataset.detailTab;
        if (activeTab === "problems") {
          renderProblemsTab();
        } else {
          renderLeaderboardTab();
        }
      });
    });

    renderProblemsTab();

    leaderboardRefreshInterval = setInterval(() => {
      if (activeTab === "leaderboard" && autoRefresh) {
        renderLeaderboardTab();
      }
    }, 15000);

    return cleanup;
  } catch (err) {
    container.innerHTML = `
      <div class="page-container">
        <div class="alert alert-danger">Failed to load contest: ${escapeHtml(err.message)}</div>
        <a href="#/contests" class="btn btn-secondary">Back to Contests</a>
      </div>
    `;
    return cleanup;
  }
}
