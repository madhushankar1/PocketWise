/** Reusable UI primitives: toasts, modals, confirm/prompt dialogs, button loading states. */
import { $, $$, escapeHtml, friendlyError } from "./utils.js";
import { icon } from "./icons.js";

/* ---------------- Toasts ---------------- */
const TOAST_ICONS = { success: "check", error: "alert", warning: "alert", info: "info" };

export function toast(message, type = "info", { timeout = 4000, title } = {}) {
  let root = $("#toast-root");
  if (!root) {
    root = document.createElement("div");
    root.id = "toast-root";
    document.body.appendChild(root);
  }
  const el = document.createElement("div");
  el.className = `toast toast-${type}`;
  el.setAttribute("role", type === "error" ? "alert" : "status");
  el.innerHTML = `${icon(TOAST_ICONS[type] || "info")}
    <div class="toast-body">${title ? `<strong>${escapeHtml(title)}</strong>` : ""}<span>${escapeHtml(message)}</span></div>
    <button class="toast-close" aria-label="Dismiss">${icon("x")}</button>`;
  const remove = () => { el.classList.add("leaving"); setTimeout(() => el.remove(), 220); };
  el.querySelector(".toast-close").addEventListener("click", remove);
  root.appendChild(el);
  if (timeout) setTimeout(remove, timeout);
}

/* ---------------- Modals ---------------- */
let openStack = [];

export function openModal(id) {
  const m = document.getElementById(id);
  if (!m) return;
  m.classList.add("open");
  m.setAttribute("aria-hidden", "false");
  document.body.classList.add("modal-open");
  openStack.push(id);
  const focusable = m.querySelector("[autofocus], input:not([type=hidden]):not([disabled]), select, textarea, button.btn-primary");
  setTimeout(() => focusable?.focus(), 60);
}

export function closeModal(id) {
  const m = document.getElementById(id);
  if (!m) return;
  m.classList.remove("open");
  m.setAttribute("aria-hidden", "true");
  openStack = openStack.filter(x => x !== id);
  if (!openStack.length) document.body.classList.remove("modal-open");
  m.dispatchEvent(new CustomEvent("modal:closed"));
}

export function initModals() {
  document.addEventListener("click", e => {
    const closer = e.target.closest("[data-close]");
    if (closer) { closeModal(closer.closest(".modal")?.id); return; }
    if (e.target.classList?.contains("modal")) closeModal(e.target.id);
  });
  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && openStack.length) closeModal(openStack[openStack.length - 1]);
  });
}

/* ---------------- Confirm / prompt ---------------- */
export function confirmDialog({ title = "Are you sure?", message = "", confirmText = "Confirm", danger = false } = {}) {
  return new Promise(resolve => {
    const m = $("#confirm-modal");
    $("#confirm-title").textContent = title;
    $("#confirm-message").textContent = message;
    const ok = $("#confirm-ok");
    ok.textContent = confirmText;
    ok.className = `btn ${danger ? "btn-danger" : "btn-primary"}`;
    let done = false;
    const finish = val => { if (done) return; done = true; cleanup(); closeModal("confirm-modal"); resolve(val); };
    const onOk = () => finish(true);
    const onClose = () => finish(false);
    function cleanup() { ok.removeEventListener("click", onOk); m.removeEventListener("modal:closed", onClose); }
    ok.addEventListener("click", onOk);
    m.addEventListener("modal:closed", onClose);
    openModal("confirm-modal");
    setTimeout(() => ok.focus(), 80);
  });
}

/**
 * Ask for a single value. `validate(value)` returns an error string or null.
 * Resolves with the value, or null if cancelled.
 */
export function promptDialog({ title, message = "", label = "", type = "text", value = "", placeholder = "", confirmText = "Save", validate, inputMode, extraButton } = {}) {
  return new Promise(resolve => {
    const m = $("#prompt-modal");
    const form = $("#prompt-form");
    $("#prompt-title").textContent = title;
    $("#prompt-message").textContent = message;
    $("#prompt-message").hidden = !message;
    $("#prompt-label").textContent = label;
    const input = $("#prompt-input");
    input.type = type; input.value = value; input.placeholder = placeholder;
    input.inputMode = inputMode || (type === "number" ? "decimal" : "text");
    input.step = type === "number" ? "0.01" : "";
    input.classList.remove("invalid");
    const err = $("#prompt-error"); err.textContent = "";
    $("#prompt-ok").textContent = confirmText;
    const extra = $("#prompt-extra");
    extra.hidden = !extraButton;
    if (extraButton) extra.textContent = extraButton.text;

    let done = false;
    const finish = val => { if (done) return; done = true; cleanup(); closeModal("prompt-modal"); resolve(val); };
    const onSubmit = e => {
      e.preventDefault();
      const v = input.value.trim();
      const problem = validate ? validate(v) : null;
      if (problem) { err.textContent = problem; input.classList.add("invalid"); input.focus(); return; }
      finish(v);
    };
    const onExtra = () => finish(extraButton.value);
    const onClose = () => finish(null);
    function cleanup() {
      form.removeEventListener("submit", onSubmit);
      extra.removeEventListener("click", onExtra);
      m.removeEventListener("modal:closed", onClose);
    }
    form.addEventListener("submit", onSubmit);
    extra.addEventListener("click", onExtra);
    m.addEventListener("modal:closed", onClose);
    openModal("prompt-modal");
    setTimeout(() => { input.focus(); input.select?.(); }, 80);
  });
}

/* ---------------- Buttons & loading ---------------- */
export function setLoading(button, loading, text) {
  if (!button) return;
  if (loading) {
    button.dataset.label = button.innerHTML;
    button.disabled = true;
    button.classList.add("loading");
    button.innerHTML = `<span class="spinner" aria-hidden="true"></span>${text ? `<span>${escapeHtml(text)}</span>` : ""}`;
  } else {
    button.disabled = false;
    button.classList.remove("loading");
    if (button.dataset.label) button.innerHTML = button.dataset.label;
  }
}

/** Runs an async action with a button spinner and toasts; returns the action result or undefined on error. */
export async function withButton(button, fn, { success, errorPrefix = "" , loadingText } = {}) {
  setLoading(button, true, loadingText);
  try {
    const result = await fn();
    if (success) toast(success, "success");
    return result;
  } catch (err) {
    console.error(err);
    toast(`${errorPrefix}${friendlyError(err)}`, "error", { timeout: 6000 });
    return undefined;
  } finally {
    setLoading(button, false);
  }
}

export function emptyState(iconName, title, text, actionHtml = "") {
  return `<div class="empty">${icon(iconName)}<h4>${escapeHtml(title)}</h4><p>${escapeHtml(text)}</p>${actionHtml}</div>`;
}

export const loadingBlock = (text = "Loading…") =>
  `<div class="loading-block"><span class="spinner"></span><span>${escapeHtml(text)}</span></div>`;

export function progressBar(pct, level = "ok") {
  const w = Math.max(0, Math.min(100, pct));
  return `<div class="progress progress-${level}" role="progressbar" aria-valuenow="${Math.round(pct)}" aria-valuemin="0" aria-valuemax="100"><span style="width:${w}%"></span></div>`;
}

export function setSegmented(container, value) {
  $$("button", container).forEach(b => {
    const on = b.dataset.value === value;
    b.classList.toggle("active", on);
    b.setAttribute("aria-pressed", on);
  });
}
