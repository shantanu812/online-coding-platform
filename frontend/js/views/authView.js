import { authApi, submissionsApi } from "../api.js";
import { showToast } from "../components.js";
import { navigate, parseCurrentHash } from "../router.js";
import { store } from "../store.js";

async function hydrateSessionAfterAuth(token) {
  store.setToken(token);
  const user = await authApi.me();
  store.setUser(user);
  try {
    const subs = await submissionsApi.mySubmissions(0, 100);
    const solvedIds = subs
      .filter((s) => s.verdict === "ACCEPTED")
      .map((s) => s.problem_id);
    store.setSolvedProblemIds(solvedIds);
  } catch {
    // Non-critical if submission history fails during login
  }
}

export function renderAuthView(container, { path }) {
  let mode = path === "/register" ? "register" : "login";
  const { query } = parseCurrentHash();
  const nextPath = query.get("next");

  function draw() {
    const isRegister = mode === "register";
    container.innerHTML = `
      <section class="auth-wrapper">
        <div class="auth-card">
          <div style="margin-bottom: 18px;">
            <h1 class="page-title" style="font-size: 22px;">${isRegister ? "Create your account" : "Welcome back"}</h1>
            <p class="page-subtitle">${isRegister ? "Join CodeForge to solve problems and compete in contests." : "Sign in to continue solving problems and tracking submissions."}</p>
          </div>

          <div class="auth-tabs">
            <button type="button" class="auth-tab ${!isRegister ? "active" : ""}" data-auth-mode="login">Sign In</button>
            <button type="button" class="auth-tab ${isRegister ? "active" : ""}" data-auth-mode="register">Register</button>
          </div>

          <div id="auth-error" class="alert alert-danger hidden"></div>

          <form id="auth-form" novalidate>
            ${
              isRegister
                ? `
              <div class="form-group">
                <label class="form-label" for="auth-fullname">Full Name</label>
                <input id="auth-fullname" class="input" type="text" placeholder="Ada Lovelace" required />
              </div>
            `
                : ""
            }
            <div class="form-group">
              <label class="form-label" for="auth-email">Email Address</label>
              <input id="auth-email" class="input" type="email" placeholder="you@example.com" required />
            </div>
            <div class="form-group">
              <label class="form-label" for="auth-password">Password</label>
              <input id="auth-password" class="input" type="password" placeholder="Enter your password" required />
            </div>

            <button id="auth-submit" class="btn btn-primary" type="submit" style="width: 100%; margin-top: 6px;">
              ${isRegister ? "Create Account & Sign In" : "Sign In"}
            </button>
          </form>
        </div>
      </section>
    `;

    container.querySelectorAll("[data-auth-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        mode = btn.dataset.authMode;
        draw();
      });
    });

    const form = container.querySelector("#auth-form");
    const errorBox = container.querySelector("#auth-error");
    const submitBtn = container.querySelector("#auth-submit");

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      errorBox.classList.add("hidden");

      const email = container.querySelector("#auth-email").value.trim();
      const password = container.querySelector("#auth-password").value;
      const fullNameInput = container.querySelector("#auth-fullname");
      const fullName = fullNameInput ? fullNameInput.value.trim() : "";

      if (isRegister && !fullName) {
        errorBox.textContent = "Please enter your full name.";
        errorBox.classList.remove("hidden");
        return;
      }
      if (!email || !password) {
        errorBox.textContent = "Email and password are required.";
        errorBox.classList.remove("hidden");
        return;
      }

      submitBtn.disabled = true;
      submitBtn.textContent = isRegister ? "Creating account..." : "Signing in...";

      try {
        if (isRegister) {
          await authApi.register({
            full_name: fullName,
            email,
            password,
          });
        }
        const tokenData = await authApi.login({ email, password });
        await hydrateSessionAfterAuth(tokenData.access_token);
        showToast(isRegister ? "Account created!" : "Signed in successfully.", "success");

        const target = nextPath && nextPath.startsWith("/") ? `#${nextPath}` : "#/problems";
        navigate(target);
      } catch (err) {
        errorBox.textContent = err.message || "Authentication failed.";
        errorBox.classList.remove("hidden");
        submitBtn.disabled = false;
        submitBtn.textContent = isRegister ? "Create Account & Sign In" : "Sign In";
      }
    });
  }

  draw();
}
