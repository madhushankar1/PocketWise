/**
 * App bootstrap for the protected area (app.html):
 * auth guard → profile → realtime listeners → optional PIN → router.
 */
import { auth, firebaseReady, onAuthStateChanged, signOut } from "./firebase.js";
import { getState, setState, subscribe, resetState } from "./state.js";
import { startListeners, ensureProfile, processRecurring, updateProfileDoc } from "./db.js";
import { $, $$, applyTheme, setCurrency, initials, escapeHtml, friendlyError, sha256 } from "./utils.js";
import { hydrateIcons, icon } from "./icons.js";
import { initModals, toast } from "./ui.js";
import { destroyAllCharts } from "./charts.js";
import { initTransactionForm, openTransactionForm } from "./views/transaction-form.js";
import { startReminders, checkBudgetAlerts, buildNotifications } from "./reminders.js";

import * as dashboard from "./views/dashboard.js";
import * as transactions from "./views/transactions.js";
import * as analytics from "./views/analytics.js";
import * as budget from "./views/budget.js";
import * as goals from "./views/goals.js";
import * as recurring from "./views/recurring.js";
import * as calendar from "./views/calendar.js";
import * as reports from "./views/reports.js";
import * as categories from "./views/categories.js";
import * as settings from "./views/settings.js";

const VIEWS = {
  dashboard: { mod: dashboard, title: "Dashboard" },
  transactions: { mod: transactions, title: "Transactions" },
  analytics: { mod: analytics, title: "Analytics" },
  budget: { mod: budget, title: "Budget" },
  goals: { mod: goals, title: "Savings Goals" },
  recurring: { mod: recurring, title: "Recurring" },
  calendar: { mod: calendar, title: "Calendar" },
  reports: { mod: reports, title: "Reports" },
  categories: { mod: categories, title: "Categories" },
  settings: { mod: settings, title: "Settings" }
};

let current = null;
let stopListeners = null;
let started = false;
let recurringProcessed = false;

applyTheme();
hydrateIcons();

if (!firebaseReady) {
  $("#boot-message").innerHTML = `Firebase isn't configured yet.<br><small>Add your project settings in <code>js/firebase-config.js</code> — see README.md.</small>`;
  $("#boot-loader .spinner")?.remove();
} else {
  onAuthStateChanged(auth, async user => {
    if (!user) {
      stopListeners?.();
      resetState();
      location.replace("index.html");
      return;
    }
    setState({ user });
    try {
      await ensureProfile(user);
    } catch (err) {
      console.error(err);
      $("#boot-message").textContent = friendlyError(err);
      $("#boot-loader .spinner")?.remove();
      return;
    }
    stopListeners = startListeners(err => toast(friendlyError(err), "error", { timeout: 8000 }));
  });
}

/* ---------- React to state changes ---------- */
subscribe(state => {
  if (!state.loaded.profile) return;
  if (!state.profile) return; // profile document being (re)created
  if (state.profile.currency) setCurrency(state.profile.currency);
  if (!started) boot(state);
  updateUserChrome(state);
  if (current && isUnlocked()) VIEWS[current].mod.render?.();
  renderNotifications();
  if (state.loaded.transactions && state.loaded.profile && state.loaded.budgets) checkBudgetAlerts(state);
  if (!recurringProcessed && state.loaded.recurring && state.loaded.transactions) {
    recurringProcessed = true;
    processRecurring().then(n => { if (n) toast(`${n} recurring transaction${n > 1 ? "s" : ""} added`, "info"); });
  }
});

function boot(state) {
  started = true;
  initModals();
  initTransactionForm();
  Object.values(VIEWS).forEach(v => v.mod.init?.());
  bindChrome();
  startReminders();
  if (state.profile?.theme && state.profile.theme !== document.documentElement.dataset.theme) applyTheme(state.profile.theme);
  $("#boot-loader").hidden = true;
  if (state.profile?.pinEnabled && !isUnlocked()) showPinLock(state);
  else showApp();
}

/* ---------- PIN lock ---------- */
const pinKey = () => `pin-unlocked-${getState().user?.uid}`;
function isUnlocked() {
  if (!getState().profile?.pinEnabled) return true;
  try { return sessionStorage.getItem(pinKey()) === "1"; } catch { return false; }
}

function showPinLock(state) {
  $("#app").hidden = true;
  $("#pin-lock").hidden = false;
  $("#pin-user").textContent = state.user.email;
  $("#pin-input").value = "";
  setTimeout(() => $("#pin-input").focus(), 50);
}

let pinAttempts = 0;
async function onPinSubmit(e) {
  e.preventDefault();
  const pin = $("#pin-input").value.trim();
  const { profile, user } = getState();
  const hash = await sha256(`${user.uid}:${pin}`);
  if (hash === profile.pinHash) {
    try { sessionStorage.setItem(pinKey(), "1"); } catch { /* ignore */ }
    pinAttempts = 0;
    $("#pin-lock").hidden = true;
    $("#pin-error").textContent = "";
    showApp();
  } else {
    pinAttempts++;
    $("#pin-error").textContent = pinAttempts >= 5 ? "Too many wrong attempts. Sign out and sign in again." : "Incorrect PIN. Try again.";
    $("#pin-input").value = "";
    if (pinAttempts >= 5) { await signOut(auth); }
  }
}

function showApp() {
  $("#app").hidden = false;
  route();
}

/* ---------- Router ---------- */
function route() {
  const name = (location.hash.replace(/^#\/?/, "").split("?")[0]) || "dashboard";
  const target = VIEWS[name] ? name : "dashboard";
  if (!isUnlocked()) return;
  $$(".view").forEach(v => { v.hidden = v.dataset.view !== target; });
  $$("[data-route]").forEach(a => a.classList.toggle("active", a.dataset.route === target));
  $("#page-title").textContent = VIEWS[target].title;
  document.title = `${VIEWS[target].title} · Paisa Expense Tracker`;
  current = target;
  closeSidebar();
  VIEWS[target].mod.render?.();
  $("#content").scrollTo?.(0, 0);
  window.scrollTo(0, 0);
}

/* ---------- Chrome: sidebar, theme, notifications, logout ---------- */
function bindChrome() {
  window.addEventListener("hashchange", route);
  $("#pin-form").addEventListener("submit", onPinSubmit);
  $("#pin-signout").addEventListener("click", logout);
  $("#menu-btn").addEventListener("click", openSidebar);
  $("#more-btn").addEventListener("click", openSidebar);
  $("#sidebar-close").addEventListener("click", closeSidebar);
  $("#sidebar-backdrop").addEventListener("click", closeSidebar);
  $("#add-tx-btn").addEventListener("click", () => openTransactionForm());
  $("#fab-add").addEventListener("click", () => openTransactionForm());
  $("#logout-btn").addEventListener("click", logout);
  $("#theme-btn").addEventListener("click", () => setTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark"));

  const panel = $("#notif-panel");
  $("#notif-btn").addEventListener("click", e => {
    e.stopPropagation();
    panel.hidden = !panel.hidden;
    $("#notif-btn").setAttribute("aria-expanded", String(!panel.hidden));
  });
  document.addEventListener("click", e => {
    if (!panel.hidden && !panel.contains(e.target)) { panel.hidden = true; $("#notif-btn").setAttribute("aria-expanded", "false"); }
  });
  panel.addEventListener("click", e => { if (e.target.closest("a")) panel.hidden = true; });
  updateThemeIcon();
}

function openSidebar() { $("#sidebar").classList.add("open"); $("#sidebar-backdrop").classList.add("show"); }
function closeSidebar() { $("#sidebar").classList.remove("open"); $("#sidebar-backdrop").classList.remove("show"); }

export async function setTheme(theme, persist = true) {
  applyTheme(theme);
  updateThemeIcon();
  destroyAllCharts();
  if (current) VIEWS[current].mod.render?.();
  if (persist) updateProfileDoc({ theme }).catch(() => {});
}

function updateThemeIcon() {
  const dark = document.documentElement.dataset.theme === "dark";
  $("#theme-btn").innerHTML = icon(dark ? "sun" : "moon");
  $("#theme-btn").setAttribute("aria-label", dark ? "Switch to light mode" : "Switch to dark mode");
}

export async function logout() {
  try {
    try { sessionStorage.removeItem(pinKey()); } catch { /* ignore */ }
    stopListeners?.();
    await signOut(auth);
  } catch (err) {
    toast(friendlyError(err), "error");
  }
}

function updateUserChrome({ user, profile }) {
  const name = profile?.displayName || user?.displayName || "";
  const ini = initials(name, user?.email || "");
  ["#sidebar-avatar", "#topbar-avatar"].forEach(s => { $(s).textContent = ini; });
  $("#sidebar-name").textContent = name || "Your account";
  $("#sidebar-email").textContent = user?.email || "";
}

function renderNotifications() {
  const items = buildNotifications(getState());
  const badge = $("#notif-count");
  badge.hidden = !items.length;
  badge.textContent = String(items.length);
  $("#notif-list").innerHTML = items.length
    ? items.map(n => `<a class="notif notif-${n.level}" href="${n.href}">${icon(n.icon)}<div><strong>${escapeHtml(n.title)}</strong><p>${escapeHtml(n.message)}</p></div></a>`).join("")
    : `<p class="muted notif-empty">You're all caught up.</p>`;
}
