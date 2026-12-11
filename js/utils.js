/** Generic helpers: DOM, formatting, dates, validation, error messages. */
import { CURRENCIES, LIMITS, PAYMENT_METHODS } from "./constants.js";

/* ---------------- DOM ---------------- */
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

export function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

export function debounce(fn, wait = 250) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), wait); };
}

/* ---------------- Money ---------------- */
let currentCurrency = CURRENCIES[0];
const formatterCache = new Map();

export function setCurrency(code) {
  currentCurrency = CURRENCIES.find(c => c.code === code) || CURRENCIES[0];
  formatterCache.clear();
}
export const getCurrency = () => currentCurrency;

function formatter(key, options) {
  if (!formatterCache.has(key)) {
    formatterCache.set(key, new Intl.NumberFormat(currentCurrency.locale, {
      style: "currency", currency: currentCurrency.code, ...options
    }));
  }
  return formatterCache.get(key);
}

/** Format an amount in the user's currency, e.g. ₹12,345.50 */
export function formatMoney(amount, { compact = false, decimals } = {}) {
  const n = Number(amount) || 0;
  if (compact && Math.abs(n) >= 100000) {
    return formatter("compact", { notation: "compact", maximumFractionDigits: 1 }).format(n);
  }
  const d = decimals ?? (Number.isInteger(round2(n)) ? 0 : 2);
  return formatter(`d${d}`, { minimumFractionDigits: d, maximumFractionDigits: d }).format(n);
}

/** Currency format safe for PDFs (built-in PDF fonts have no ₹ glyph): "INR 1,234.00" */
export function formatMoneyPlain(amount) {
  return new Intl.NumberFormat(currentCurrency.locale, {
    style: "currency", currency: currentCurrency.code, currencyDisplay: "code",
    minimumFractionDigits: 2, maximumFractionDigits: 2
  }).format(Number(amount) || 0).replace(/[  ]/g, " ");
}

export const round2 = n => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
export const sumBy = (arr, fn) => round2(arr.reduce((acc, x) => acc + (Number(fn(x)) || 0), 0));
export const percent = (part, whole) => (whole > 0 ? (part / whole) * 100 : 0);

/* ---------------- Dates (all stored as local "YYYY-MM-DD" strings) ---------------- */
const pad = n => String(n).padStart(2, "0");
export const toDateStr = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const todayStr = () => toDateStr(new Date());
export const monthKey = dateStr => String(dateStr).slice(0, 7);

export function parseDate(str) {
  const [y, m, d] = String(str).split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}
export function isValidDateStr(str) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(str || "")) return false;
  const d = parseDate(str);
  return toDateStr(d) === str && d.getFullYear() >= 1970 && d.getFullYear() <= 2100;
}
export function addDays(date, n) {
  const d = new Date(date); d.setDate(d.getDate() + n); return d;
}
export const daysInMonth = (y, m) => new Date(y, m + 1, 0).getDate();
/** Add months, clamping the day (31 Jan + 1 month → 28/29 Feb). */
export function addMonths(date, n, day = date.getDate()) {
  const y = date.getFullYear(), m = date.getMonth() + n;
  const target = new Date(y, m, 1);
  target.setDate(Math.min(day, daysInMonth(target.getFullYear(), target.getMonth())));
  return target;
}
export function startOfWeek(date) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const diff = (d.getDay() + 6) % 7; // Monday = 0
  return addDays(d, -diff);
}
export const daysBetween = (a, b) => Math.round((parseDate(b) - parseDate(a)) / 86400000);

/** Start/end date strings + label for a dashboard/report period. */
export function getPeriodRange(period, ref = new Date()) {
  const y = ref.getFullYear(), m = ref.getMonth();
  switch (period) {
    case "day":
      return { start: toDateStr(ref), end: toDateStr(ref), label: formatDate(toDateStr(ref), { weekday: "long", day: "numeric", month: "long", year: "numeric" }) };
    case "week": {
      const s = startOfWeek(ref), e = addDays(s, 6);
      return { start: toDateStr(s), end: toDateStr(e), label: `${formatDate(toDateStr(s))} – ${formatDate(toDateStr(e))}` };
    }
    case "year":
      return { start: `${y}-01-01`, end: `${y}-12-31`, label: `Year ${y}` };
    case "month":
    default: {
      const s = new Date(y, m, 1), e = new Date(y, m + 1, 0);
      return { start: toDateStr(s), end: toDateStr(e), label: s.toLocaleDateString("en-IN", { month: "long", year: "numeric" }) };
    }
  }
}

export function formatDate(str, opts = { day: "numeric", month: "short", year: "numeric" }) {
  if (!str) return "";
  return parseDate(str).toLocaleDateString("en-IN", opts);
}
export function monthLabel(key, opts = { month: "short", year: "2-digit" }) {
  const [y, m] = key.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString("en-IN", opts);
}
export function relativeDay(str) {
  const diff = daysBetween(todayStr(), str);
  if (diff === 0) return "Today";
  if (diff === -1) return "Yesterday";
  if (diff === 1) return "Tomorrow";
  return formatDate(str);
}

/* ---------------- Validation ---------------- */
export function parseAmount(value) {
  const n = Number(String(value).replace(/,/g, "").trim());
  return Number.isFinite(n) ? n : NaN;
}

export function validateAmount(value, { allowZero = false } = {}) {
  const n = parseAmount(value);
  if (String(value).trim() === "" || Number.isNaN(n)) return "Enter a valid amount";
  if (allowZero ? n < 0 : n <= 0) return allowZero ? "Amount cannot be negative" : "Amount must be greater than 0";
  if (n > LIMITS.amountMax) return "Amount is too large";
  if (Math.abs(round2(n) - n) > 1e-9) return "Use at most 2 decimal places";
  return null;
}

/** Validates a transaction payload. Returns { valid, errors: {field: message} }. */
export function validateTransaction(t, categoryExists) {
  const errors = {};
  const title = (t.title || "").trim();
  if (!title) errors.title = "Title is required";
  else if (title.length > LIMITS.titleMax) errors.title = `Max ${LIMITS.titleMax} characters`;
  const amountErr = validateAmount(t.amount);
  if (amountErr) errors.amount = amountErr;
  if (!["income", "expense"].includes(t.type)) errors.type = "Choose income or expense";
  if (!t.category || (categoryExists && !categoryExists(t.category))) errors.category = "Choose a category";
  if (!isValidDateStr(t.date)) errors.date = "Choose a valid date";
  if (!PAYMENT_METHODS.some(p => p.id === t.paymentMethod)) errors.paymentMethod = "Choose a payment method";
  if ((t.description || "").length > LIMITS.descriptionMax) errors.description = `Max ${LIMITS.descriptionMax} characters`;
  return { valid: Object.keys(errors).length === 0, errors };
}

/** Show / clear field errors inside a form. Fields need a sibling .field-error[data-for=name]. */
export function showFormErrors(form, errors = {}) {
  $$(".field-error", form).forEach(el => {
    const msg = errors[el.dataset.for] || "";
    el.textContent = msg;
    const input = form.elements[el.dataset.for];
    const target = input instanceof RadioNodeList ? null : input;
    if (target) target.classList.toggle("invalid", !!msg);
  });
  const first = Object.keys(errors)[0];
  const el = first && form.elements[first];
  if (el && el.focus && !(el instanceof RadioNodeList)) el.focus();
}

export function passwordProblem(pw) {
  if (!pw || pw.length < 8) return "Password must be at least 8 characters";
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return "Use at least one letter and one number";
  return null;
}

/* ---------------- Errors ---------------- */
const FIREBASE_ERRORS = {
  "auth/invalid-email": "That email address doesn't look right.",
  "auth/user-disabled": "This account has been disabled.",
  "auth/user-not-found": "Incorrect email or password.",
  "auth/wrong-password": "Incorrect email or password.",
  "auth/invalid-credential": "Incorrect email or password.",
  "auth/invalid-login-credentials": "Incorrect email or password.",
  "auth/email-already-in-use": "An account with this email already exists. Try signing in.",
  "auth/weak-password": "Password is too weak. Use at least 8 characters.",
  "auth/too-many-requests": "Too many attempts. Please wait a few minutes and try again.",
  "auth/network-request-failed": "Network error. Check your internet connection.",
  "auth/requires-recent-login": "For security, please confirm your password and try again.",
  "auth/missing-password": "Please enter your password.",
  "auth/api-key-not-valid.-please-pass-a-valid-api-key.": "Firebase is not configured. Add your project config in js/firebase-config.js.",
  "auth/operation-not-allowed": "Email/password sign-in is not enabled in the Firebase console.",
  "permission-denied": "You don't have permission to do that. Check your Firestore security rules.",
  "unavailable": "Can't reach the server. Your changes will sync when you're back online.",
  "storage/unauthorized": "You don't have permission to access this receipt.",
  "storage/object-not-found": "That receipt no longer exists.",
  "storage/quota-exceeded": "Storage quota exceeded.",
  "storage/retry-limit-exceeded": "Upload timed out. Please try again.",
  "storage/no-default-bucket": "Firebase Storage isn't set up for this project, so receipts can't be uploaded."
};

export function friendlyError(err) {
  if (!err) return "Something went wrong.";
  const code = err.code || "";
  if (FIREBASE_ERRORS[code]) return FIREBASE_ERRORS[code];
  if (code.startsWith("auth/api-key-not-valid")) return FIREBASE_ERRORS["auth/api-key-not-valid.-please-pass-a-valid-api-key."];
  return err.message ? err.message.replace(/^Firebase:\s*/, "").replace(/\s*\(.*\)\.?$/, ".") : "Something went wrong.";
}

/* ---------------- Misc ---------------- */
export async function sha256(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, "0")).join("");
}

export function initials(name = "", email = "") {
  const src = name.trim() || email;
  const parts = src.split(/[\s@._-]+/).filter(Boolean);
  return ((parts[0]?.[0] || "?") + (parts[1]?.[0] || "")).toUpperCase();
}

export function paymentLabel(id) {
  return PAYMENT_METHODS.find(p => p.id === id)?.label || id || "—";
}

/** Load a classic <script> once (used for heavy export libraries). */
const scriptPromises = new Map();
export function loadScript(src) {
  if (!scriptPromises.has(src)) {
    scriptPromises.set(src, new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = src; s.async = true;
      s.onload = resolve;
      s.onerror = () => { scriptPromises.delete(src); reject(new Error(`Failed to load ${src}`)); };
      document.head.appendChild(s);
    }));
  }
  return scriptPromises.get(src);
}

export function applyTheme(theme) {
  const t = theme || localStorage.getItem("theme") ||
    (window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light");
  document.documentElement.dataset.theme = t;
  try { localStorage.setItem("theme", t); } catch { /* storage blocked */ }
  return t;
}
