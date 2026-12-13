import { authApi, healthApi, submissionsApi } from "./api.js";
import { escapeHtml, showToast } from "./components.js";
import { navigate, parseCurrentHash, registerRoute, startRouter } from "./router.js";
import { store } from "./store.js";
import { renderAdminView } from "./views/adminView.js";
import { renderAuthView } from "./views/authView.js";
import { renderContestDetailView } from "./views/contestDetailView.js";
import { renderContestsView } from "./views/contestsView.js";
import { renderProblemsView } from "./views/problemsView.js";
import { renderSubmissionsView } from "./views/submissionsView.js";
import { renderWorkspaceView } from "./views/workspaceView.js";

function renderNavbar() {
  const header = document.getElementById("app-header");
  if (!header) return;

  const { user, theme, apiHealthy } = store.getState();
  const { path } = parseCurrentHash();

  const healthClass =
    apiHealthy === true ? "healthy" : apiHealthy === false ? "unhealthy" : "";
  const healthLabel =
    apiHealthy === true
      ? "API Online"
      : apiHealthy === false
      ? "API Offline"
      : "Checking...";

  const initials = user?.full_name
    ? user.full_name
        .split(/\s+/)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase() || "")
        .join("")
    : "?";

  header.innerHTML = `
    <div class="navbar-inner">
      <div class="navbar-left">
        <a href="${user ? "#/problems" : "#/login"}" class="brand">
          <span class="brand-mark">&lt;/&gt;</span>
          <span class="brand-text">CodeForge</span>
        </a>
        ${
          user
            ? `
          <nav class="nav-links" aria-label="Main navigation">
            <a href="#/problems" class="nav-link ${path.startsWith("/problems") ? "active" : ""}">Problems</a>
            <a href="#/contests" class="nav-link ${path.startsWith("/contests") ? "active" : ""}">Contests</a>
            <a href="#/submissions" class="nav-link ${path.startsWith("/submissions") ? "active" : ""}">Submissions</a>
            ${
              user.is_admin
                ? `<a href="#/admin" class="nav-link ${path.startsWith("/admin") ? "active" : ""}">Admin</a>`
                : ""
            }
          </nav>
        `
            : ""
        }
      </div>

      <div class="navbar-right">
        <span class="health-pill" title="Backend Judge & API Status">
          <span class="health-dot ${healthClass}"></span>
          <span>${healthLabel}</span>
        </span>

        <button id="btn-theme-toggle" class="btn btn-secondary btn-sm" type="button" title="Toggle theme">
          ${theme === "dark" ? "Light" : "Dark"}
        </button>

        ${
          user
            ? `
          <div class="user-chip" title="${escapeHtml(user.email)}">
            <span class="user-avatar">${escapeHtml(initials)}</span>
            <span class="user-name">${escapeHtml(user.full_name)}</span>
            ${user.is_admin ? `<span class="badge badge-accent">Admin</span>` : ""}
          </div>
          <button id="btn-logout" class="btn btn-ghost btn-sm" type="button">Logout</button>
        `
            : `
          <a href="#/login" class="btn btn-primary btn-sm">Sign In</a>
        `
        }
      </div>
    </div>
  `;

  header.querySelector("#btn-theme-toggle")?.addEventListener("click", () => {
    store.toggleTheme();
  });

  header.querySelector("#btn-logout")?.addEventListener("click", () => {
    store.clearSession();
    showToast("Logged out", "info", 2000);
    navigate("#/login");
  });
}

async function checkApiHealth() {
  try {
    const res = await healthApi.check();
    store.setApiHealthy(res?.status === "healthy");
  } catch {
    store.setApiHealthy(false);
  }
}

async function restoreSession() {
  const { token } = store.getState();
  if (!token) return;

  try {
    const user = await authApi.me();
    store.setUser(user);
    const subs = await submissionsApi.mySubmissions(0, 100).catch(() => []);
    store.setSolvedProblemIds(
      subs.filter((s) => s.verdict === "ACCEPTED").map((s) => s.problem_id)
    );
  } catch {
    store.clearSession();
  }
}

async function bootstrap() {
  registerRoute("/login", renderAuthView, { requiresAuth: false });
  registerRoute("/register", renderAuthView, { requiresAuth: false });
  registerRoute("/problems", renderProblemsView, { requiresAuth: true });
  registerRoute("/problems/:slug", renderWorkspaceView, { requiresAuth: true });
  registerRoute("/submissions", renderSubmissionsView, { requiresAuth: true });
  registerRoute("/contests", renderContestsView, { requiresAuth: true });
  registerRoute("/contests/:id", renderContestDetailView, { requiresAuth: true });
  registerRoute("/admin", renderAdminView, { requiresAuth: true, requiresAdmin: true });

  store.subscribe(renderNavbar);
  window.addEventListener("hashchange", renderNavbar);

  await Promise.all([checkApiHealth(), restoreSession()]);
  renderNavbar();
  startRouter();
}

bootstrap();
