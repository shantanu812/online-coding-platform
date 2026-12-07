const TOKEN_KEY = "ocp_access_token";
const THEME_KEY = "ocp_theme";
const DRAFT_PREFIX = "ocp_draft_";
const LANG_KEY = "ocp_preferred_lang";

const listeners = new Set();

const state = {
  token: localStorage.getItem(TOKEN_KEY) || null,
  user: null,
  theme: localStorage.getItem(THEME_KEY) || "dark",
  apiHealthy: null,
  solvedProblemIds: new Set(),
};

function notify() {
  for (const listener of listeners) {
    listener(state);
  }
}

export const store = {
  getState() {
    return state;
  },

  subscribe(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },

  setToken(token) {
    state.token = token;
    if (token) {
      localStorage.setItem(TOKEN_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_KEY);
    }
    notify();
  },

  setUser(user) {
    state.user = user;
    notify();
  },

  clearSession() {
    state.token = null;
    state.user = null;
    state.solvedProblemIds = new Set();
    localStorage.removeItem(TOKEN_KEY);
    notify();
  },

  setTheme(theme) {
    state.theme = theme === "light" ? "light" : "dark";
    localStorage.setItem(THEME_KEY, state.theme);
    document.documentElement.setAttribute("data-theme", state.theme);
    notify();
  },

  toggleTheme() {
    this.setTheme(state.theme === "dark" ? "light" : "dark");
  },

  setApiHealthy(healthy) {
    state.apiHealthy = healthy;
    notify();
  },

  setSolvedProblemIds(ids) {
    state.solvedProblemIds = new Set(ids);
    notify();
  },

  markProblemSolved(problemId) {
    state.solvedProblemIds.add(problemId);
    notify();
  },

  getPreferredLanguage() {
    return localStorage.getItem(LANG_KEY) || "python";
  },

  setPreferredLanguage(language) {
    localStorage.setItem(LANG_KEY, language);
  },

  getDraft(problemId, language) {
    return localStorage.getItem(`${DRAFT_PREFIX}${problemId}_${language}`);
  },

  saveDraft(problemId, language, code) {
    localStorage.setItem(`${DRAFT_PREFIX}${problemId}_${language}`, code);
  },
};

document.documentElement.setAttribute("data-theme", state.theme);
