import { showToast } from "./components.js";
import { store } from "./store.js";

const routes = [];
let activeCleanup = null;

export function registerRoute(
  pattern,
  handler,
  { requiresAuth = true, requiresAdmin = false } = {}
) {
  const paramNames = [];
  const regexSource = pattern
    .replace(/:([^/]+)/g, (_, name) => {
      paramNames.push(name);
      return "([^/]+)";
    })
    .replace(/\//g, "\\/");

  routes.push({
    pattern,
    regex: new RegExp(`^${regexSource}$`),
    paramNames,
    handler,
    requiresAuth,
    requiresAdmin,
  });
}

export function navigate(hashPath) {
  if (window.location.hash === hashPath) {
    handleRouteChange();
  } else {
    window.location.hash = hashPath;
  }
}

export function parseCurrentHash() {
  const raw = window.location.hash.replace(/^#/, "") || "/problems";
  const [pathPart, queryPart = ""] = raw.split("?");
  const normalizedPath = pathPart === "/" ? "/problems" : pathPart;
  const query = new URLSearchParams(queryPart);
  return { path: normalizedPath, query, raw };
}

export async function handleRouteChange() {
  if (typeof activeCleanup === "function") {
    activeCleanup();
    activeCleanup = null;
  }

  const { path, query, raw } = parseCurrentHash();
  const { token, user } = store.getState();
  const isAuthenticated = Boolean(token && user);

  for (const route of routes) {
    const match = path.match(route.regex);
    if (!match) continue;

    if (route.requiresAuth && !isAuthenticated) {
      const next = encodeURIComponent(raw);
      window.location.hash = `#/login?next=${next}`;
      return;
    }

    if (route.requiresAdmin && !user?.is_admin) {
      showToast("Admin privileges required.", "error");
      window.location.hash = "#/problems";
      return;
    }

    if (!route.requiresAuth && isAuthenticated && (path === "/login" || path === "/register")) {
      window.location.hash = "#/problems";
      return;
    }

    const params = {};
    route.paramNames.forEach((name, idx) => {
      params[name] = decodeURIComponent(match[idx + 1]);
    });

    const appRoot = document.getElementById("app-root");
    const cleanup = await route.handler(appRoot, { params, query, path });
    if (typeof cleanup === "function") {
      activeCleanup = cleanup;
    }
    return;
  }

  window.location.hash = isAuthenticated ? "#/problems" : "#/login";
}

export function startRouter() {
  window.addEventListener("hashchange", handleRouteChange);
  handleRouteChange();
}
