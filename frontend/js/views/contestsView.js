import { contestsApi } from "../api.js";
import {
  escapeHtml,
  formatCountdown,
  formatDateTime,
  renderContestStatusBadge,
  showToast,
} from "../components.js";

export async function renderContestsView(container) {
  container.innerHTML = `
    <div class="page-container">
      <div class="loading-center"><span class="spinner"></span> Loading contests...</div>
    </div>
  `;

  let countdownInterval = null;

  try {
    const contests = await contestsApi.list(0, 100);
    let activeFilter = "ALL";
    const registeredIds = new Set();

    container.innerHTML = `
      <section class="page-container">
        <div class="page-header">
          <div>
            <h1 class="page-title">Coding Contests</h1>
            <p class="page-subtitle">Compete live on timed algorithmic rounds and climb the standings.</p>
          </div>
        </div>

        <div class="tabs">
          <button class="tab-btn active" data-contest-tab="ALL">All (${contests.length})</button>
          <button class="tab-btn" data-contest-tab="RUNNING">Live Now (${contests.filter((c) => c.status === "RUNNING").length})</button>
          <button class="tab-btn" data-contest-tab="UPCOMING">Upcoming (${contests.filter((c) => c.status === "UPCOMING").length})</button>
          <button class="tab-btn" data-contest-tab="FINISHED">Past (${contests.filter((c) => c.status === "FINISHED").length})</button>
        </div>

        <div id="contests-grid-host"></div>
      </section>
    `;

    const gridHost = container.querySelector("#contests-grid-host");

    function updateCountdowns() {
      gridHost.querySelectorAll("[data-countdown-target]").forEach((el) => {
        const prefix = el.dataset.countdownPrefix || "";
        el.textContent = `${prefix}${formatCountdown(el.dataset.countdownTarget)}`;
      });
    }

    function renderGrid() {
      const filtered =
        activeFilter === "ALL"
          ? contests
          : contests.filter((c) => c.status === activeFilter);

      if (filtered.length === 0) {
        gridHost.innerHTML = `
          <div class="card empty-state">
            <h3>No contests in this category</h3>
            <p>Check another tab or come back soon for upcoming rounds.</p>
          </div>
        `;
        return;
      }

      gridHost.innerHTML = `
        <div class="cards-grid">
          ${filtered
            .map((contest) => {
              const isUpcoming = contest.status === "UPCOMING";
              const isRunning = contest.status === "RUNNING";
              const isRegistered = registeredIds.has(contest.id);
              const timerTarget = isRunning
                ? contest.end_time
                : isUpcoming
                ? contest.start_time
                : null;
              const timerPrefix = isRunning ? "Ends in " : "Starts in ";

              return `
                <article class="card contest-card">
                  <div>
                    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px;">
                      ${renderContestStatusBadge(contest.status)}
                      <span class="badge badge-neutral">${escapeHtml(contest.visibility)}</span>
                    </div>
                    <h2 style="margin:0 0 6px;font-size:17px;">${escapeHtml(contest.title)}</h2>
                    <p style="margin:0;color:var(--text-secondary);font-size:13px;">
                      ${escapeHtml(contest.description || "Timed competitive programming contest.")}
                    </p>
                  </div>

                  <div class="contest-meta">
                    <div>
                      <div style="color:var(--text-muted);">Starts</div>
                      <div>${escapeHtml(formatDateTime(contest.start_time))}</div>
                    </div>
                    <div>
                      <div style="color:var(--text-muted);">Duration</div>
                      <div class="mono">${contest.duration_minutes} min</div>
                    </div>
                    ${
                      timerTarget
                        ? `<div style="grid-column:span 2;">
                             <span class="mono" style="color:var(--accent-text);font-weight:600;"
                               data-countdown-target="${escapeHtml(timerTarget)}"
                               data-countdown-prefix="${timerPrefix}">
                               ${timerPrefix}${formatCountdown(timerTarget)}
                             </span>
                           </div>`
                        : ""
                    }
                  </div>

                  <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
                    ${
                      isUpcoming
                        ? `<button type="button" class="btn ${isRegistered ? "btn-success" : "btn-primary"} btn-sm"
                             data-register-contest="${contest.id}" ${isRegistered ? "disabled" : ""}>
                             ${isRegistered ? "Registered" : "Register"}
                           </button>`
                        : `<a class="btn btn-primary btn-sm" href="#/contests/${contest.id}">
                             ${isRunning ? "Enter Contest" : "View Standings"}
                           </a>`
                    }
                    <a class="btn btn-secondary btn-sm" href="#/contests/${contest.id}">Details</a>
                  </div>
                </article>
              `;
            })
            .join("")}
        </div>
      `;

      gridHost.querySelectorAll("[data-register-contest]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const cid = Number(btn.dataset.registerContest);
          btn.disabled = true;
          btn.textContent = "Registering...";
          try {
            await contestsApi.register(cid);
            registeredIds.add(cid);
            showToast("Registered for contest!", "success");
            renderGrid();
          } catch (err) {
            if ((err.message || "").toLowerCase().includes("already registered")) {
              registeredIds.add(cid);
              showToast("You are already registered.", "info");
              renderGrid();
            } else {
              btn.disabled = false;
              btn.textContent = "Register";
              showToast(err.message, "error");
            }
          }
        });
      });
    }

    container.querySelectorAll("[data-contest-tab]").forEach((tab) => {
      tab.addEventListener("click", () => {
        container.querySelectorAll("[data-contest-tab]").forEach((t) => t.classList.remove("active"));
        tab.classList.add("active");
        activeFilter = tab.dataset.contestTab;
        renderGrid();
      });
    });

    renderGrid();
    countdownInterval = setInterval(updateCountdowns, 1000);
  } catch (err) {
    container.innerHTML = `
      <div class="page-container">
        <div class="alert alert-danger">Failed to load contests: ${escapeHtml(err.message)}</div>
      </div>
    `;
  }

  return () => {
    if (countdownInterval) clearInterval(countdownInterval);
  };
}
