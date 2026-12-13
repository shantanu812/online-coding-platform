import { API_BASE_URL } from "./config.js";
import { store } from "./store.js";

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

function extractErrorMessage(payload, fallbackStatus) {
  if (!payload) return `Request failed (${fallbackStatus})`;
  if (typeof payload.detail === "string") return payload.detail;
  if (Array.isArray(payload.detail)) {
    return payload.detail
      .map((item) => item?.msg || JSON.stringify(item))
      .join("; ");
  }
  return payload.message || `Request failed (${fallbackStatus})`;
}

export async function apiFetch(path, options = {}) {
  const { token } = store.getState();
  const headers = new Headers(options.headers || {});

  if (options.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (token && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
  });

  if (response.status === 204) {
    return null;
  }

  let data = null;
  const contentType = response.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    data = await response.json();
  }

  if (!response.ok) {
    if (response.status === 401 && !options.skipAuthRedirect) {
      store.clearSession();
      if (!window.location.hash.startsWith("#/login")) {
        window.location.hash = "#/login";
      }
    }
    throw new ApiError(extractErrorMessage(data, response.status), response.status);
  }

  return data;
}

export const healthApi = {
  check: () => apiFetch("/health", { skipAuthRedirect: true }),
};

export const authApi = {
  register: (payload) =>
    apiFetch("/auth/register", {
      method: "POST",
      body: JSON.stringify(payload),
      skipAuthRedirect: true,
    }),
  login: (payload) =>
    apiFetch("/auth/login", {
      method: "POST",
      body: JSON.stringify(payload),
      skipAuthRedirect: true,
    }),
  me: () => apiFetch("/auth/me"),
};

export const problemsApi = {
  list: (skip = 0, limit = 100) =>
    apiFetch(`/problems?skip=${skip}&limit=${limit}`),
  getById: (problemId) => apiFetch(`/problems/${problemId}`),
  getBySlug: (slug) => apiFetch(`/problems/slug/${encodeURIComponent(slug)}`),
  getSamples: (problemId) => apiFetch(`/problems/${problemId}/samples`),
};

export const submissionsApi = {
  submit: (problemId, { language, source_code, contest_id = null }) =>
    apiFetch(`/problems/${problemId}/submit`, {
      method: "POST",
      body: JSON.stringify({
        language,
        source_code,
        ...(contest_id ? { contest_id: Number(contest_id) } : {}),
      }),
    }),
  getById: (submissionId) => apiFetch(`/submissions/${submissionId}`),
  mySubmissions: (skip = 0, limit = 100) =>
    apiFetch(`/users/me/submissions?skip=${skip}&limit=${limit}`),
};

export const contestsApi = {
  list: (skip = 0, limit = 100) =>
    apiFetch(`/contests?skip=${skip}&limit=${limit}`),
  getById: (contestId) => apiFetch(`/contests/${contestId}`),
  register: (contestId) =>
    apiFetch("/contests/register", {
      method: "POST",
      body: JSON.stringify({ contest_id: Number(contestId) }),
    }),
  problems: (contestId) => apiFetch(`/contests/${contestId}/problems`),
  leaderboard: (contestId) => apiFetch(`/contests/${contestId}/leaderboard`),
  myLeaderboardEntry: (contestId) =>
    apiFetch(`/contests/${contestId}/leaderboard/me`),
};

export const adminApi = {
  createProblem: (payload) =>
    apiFetch("/problems", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateProblem: (problemId, payload) =>
    apiFetch(`/problems/${problemId}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
  deleteProblem: (problemId) =>
    apiFetch(`/problems/${problemId}`, {
      method: "DELETE",
    }),

  listTestCases: (problemId) =>
    apiFetch(`/problems/${problemId}/test-cases`),
  createTestCase: (problemId, payload) =>
    apiFetch(`/problems/${problemId}/test-cases`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  getTestCase: (testCaseId) => apiFetch(`/test-cases/${testCaseId}`),
  updateTestCase: (testCaseId, payload) =>
    apiFetch(`/test-cases/${testCaseId}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
  deleteTestCase: (testCaseId) =>
    apiFetch(`/test-cases/${testCaseId}`, {
      method: "DELETE",
    }),

  createContest: (payload) =>
    apiFetch("/contests", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateContest: (contestId, payload) =>
    apiFetch(`/contests/${contestId}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
  deleteContest: (contestId) =>
    apiFetch(`/contests/${contestId}`, {
      method: "DELETE",
    }),
  addContestProblem: (contestId, problemId) =>
    apiFetch(`/contests/${contestId}/problems`, {
      method: "POST",
      body: JSON.stringify({ problem_id: Number(problemId) }),
    }),
  removeContestProblem: (contestId, problemId) =>
    apiFetch(`/contests/${contestId}/problems/${problemId}`, {
      method: "DELETE",
    }),
  listContestParticipants: (contestId) =>
    apiFetch(`/contests/${contestId}/participants`),

  listSubmissions: (skip = 0, limit = 100) =>
    apiFetch(`/submissions?skip=${skip}&limit=${limit}`),
  listProblemSubmissions: (problemId, skip = 0, limit = 100) =>
    apiFetch(`/problems/${problemId}/submissions?skip=${skip}&limit=${limit}`),
  judgeSubmission: (submissionId) =>
    apiFetch(`/submissions/${submissionId}/judge`, {
      method: "POST",
    }),

  listUsers: (skip = 0, limit = 100) =>
    apiFetch(`/users/?skip=${skip}&limit=${limit}`),
};
