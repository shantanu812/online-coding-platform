import { LANGUAGES, VERDICT_META } from "./config.js";

export function escapeHtml(value) {
  if (value === null || value === undefined) return "";
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function showToast(message, type = "info", durationMs = 3600) {
  const root = document.getElementById("toast-root");
  if (!root) return;

  const toast = document.createElement("div");
  toast.className = `toast ${type}`;
  toast.innerHTML = `
    <span>${escapeHtml(message)}</span>
    <button class="btn btn-ghost btn-sm" aria-label="Dismiss">&times;</button>
  `;

  const dismiss = () => toast.remove();
  toast.querySelector("button").addEventListener("click", dismiss);
  root.appendChild(toast);

  if (durationMs > 0) {
    setTimeout(dismiss, durationMs);
  }
}

export function openModal(title, bodyHtmlOrNode, { size = "md" } = {}) {
  const backdrop = document.getElementById("modal-root");
  if (!backdrop) return;

  const sizeClass =
    size === "xl" ? "modal-panel-xl" : size === "lg" ? "modal-panel-lg" : "";

  backdrop.innerHTML = `
    <div class="modal-panel ${sizeClass}">
      <div class="modal-header">
        <h3 class="modal-title">${escapeHtml(title)}</h3>
        <button class="btn btn-ghost btn-sm" data-modal-close aria-label="Close">&times;</button>
      </div>
      <div class="modal-body"></div>
    </div>
  `;

  const body = backdrop.querySelector(".modal-body");
  if (typeof bodyHtmlOrNode === "string") {
    body.innerHTML = bodyHtmlOrNode;
  } else if (bodyHtmlOrNode instanceof Node) {
    body.appendChild(bodyHtmlOrNode);
  }

  backdrop.classList.remove("hidden");

  const close = () => closeModal();
  backdrop.querySelector("[data-modal-close]").addEventListener("click", close);
  backdrop.onclick = (event) => {
    if (event.target === backdrop) close();
  };
}

export function closeModal() {
  const backdrop = document.getElementById("modal-root");
  if (!backdrop) return;
  backdrop.classList.add("hidden");
  backdrop.innerHTML = "";
  backdrop.onclick = null;
}

export function renderDifficultyBadge(difficulty) {
  const map = {
    Easy: "success",
    Medium: "warning",
    Hard: "danger",
  };
  const variant = map[difficulty] || "neutral";
  return `<span class="badge badge-${variant}">${escapeHtml(difficulty)}</span>`;
}

export function renderVerdictBadge(status, verdict) {
  if (status === "PENDING") {
    return `<span class="badge badge-neutral">Pending</span>`;
  }
  if (status === "RUNNING") {
    return `<span class="badge badge-info"><span class="spinner" style="width:11px;height:11px;"></span> Judging</span>`;
  }
  const meta = VERDICT_META[verdict] || {
    label: verdict || status || "Unknown",
    variant: "neutral",
  };
  return `<span class="badge badge-${meta.variant}">${escapeHtml(meta.label)}</span>`;
}

export function renderContestStatusBadge(status) {
  const map = {
    RUNNING: { label: "Live Now", variant: "success" },
    UPCOMING: { label: "Upcoming", variant: "warning" },
    FINISHED: { label: "Finished", variant: "neutral" },
  };
  const meta = map[status] || { label: status, variant: "neutral" };
  return `<span class="badge badge-${meta.variant}">${escapeHtml(meta.label)}</span>`;
}

export function formatLanguageLabel(lang) {
  return LANGUAGES[lang]?.label || lang;
}

export function formatDateTime(isoString) {
  if (!isoString) return "—";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatCountdown(targetIso) {
  const diffMs = new Date(targetIso).getTime() - Date.now();
  if (Number.isNaN(diffMs) || diffMs <= 0) return "00:00:00";

  const totalSec = Math.floor(diffMs / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;

  const pad = (n) => String(n).padStart(2, "0");
  const clock = `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  return days > 0 ? `${days}d ${clock}` : clock;
}

export async function copyToClipboard(text, buttonEl = null) {
  try {
    await navigator.clipboard.writeText(text);
    if (buttonEl) {
      const original = buttonEl.textContent;
      buttonEl.textContent = "Copied";
      setTimeout(() => {
        buttonEl.textContent = original;
      }, 1400);
    } else {
      showToast("Copied to clipboard", "success", 1800);
    }
  } catch {
    showToast("Could not access clipboard", "error");
  }
}
