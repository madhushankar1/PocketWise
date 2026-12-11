/**
 * In-app alerts: budget thresholds (80% / exceeded), daily logging reminder,
 * upcoming recurring transactions and goal deadlines → notification bell + toasts.
 */
import { getState, getCategory } from "./state.js";
import { budgetStatus } from "./calc.js";
import { nextOccurrence } from "./recurring-engine.js";
import { todayStr, toDateStr, addDays, formatMoney, relativeDay, daysBetween } from "./utils.js";
import { toast } from "./ui.js";

const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* ignore */ } }
};
const RANK = { none: 0, ok: 0, warn: 1, over: 2 };

/** Toast once per month per scope when a budget crosses 80% or 100%. */
export function checkBudgetAlerts(state) {
  const status = budgetStatus(state);
  const uid = state.user?.uid;
  const check = (scope, label, s) => {
    const key = `budget-alert:${uid}:${status.monthKey}:${scope}`;
    const prev = store.get(key) || "ok";
    if (RANK[s.level] > RANK[prev]) {
      if (s.level === "over") {
        toast(`${label} budget exceeded by ${formatMoney(-s.remaining)}.`, "error", { title: "Budget exceeded", timeout: 8000 });
      } else if (s.level === "warn") {
        toast(`You've used ${Math.round(s.pct)}% of your ${label.toLowerCase()} budget. ${formatMoney(s.remaining)} left.`, "warning", { title: "Budget warning", timeout: 7000 });
      }
    }
    if (RANK[s.level] !== RANK[prev]) store.set(key, s.level === "none" ? "ok" : s.level);
  };
  if (status.overall.budget) check("overall", "Monthly", status.overall);
  status.categories.forEach(c => check(`cat-${c.id}`, getCategory(c.id).name, c));
}

/** Items for the notification bell. */
export function buildNotifications(state) {
  const items = [];
  if (!state.loaded.transactions) return items;
  const status = budgetStatus(state);
  const o = status.overall;
  if (o.level === "over") items.push({ level: "danger", icon: "alert", title: "Monthly budget exceeded", message: `Over by ${formatMoney(-o.remaining)}`, href: "#/budget" });
  else if (o.level === "warn") items.push({ level: "warn", icon: "alert", title: `${Math.round(o.pct)}% of monthly budget used`, message: `${formatMoney(o.remaining)} left for ${o.daysLeft} day(s)`, href: "#/budget" });
  status.categories.filter(c => c.level !== "ok").forEach(c => {
    const cat = getCategory(c.id);
    items.push({
      level: c.level === "over" ? "danger" : "warn", icon: "alert",
      title: `${cat.name}: ${c.level === "over" ? "over budget" : `${Math.round(c.pct)}% used`}`,
      message: `${formatMoney(c.spent)} of ${formatMoney(c.budget)}`, href: "#/budget"
    });
  });

  const today = todayStr();
  const horizon = toDateStr(addDays(new Date(), 3));
  state.recurring.filter(r => r.active).forEach(r => {
    const next = nextOccurrence(r, today);
    if (next && next <= horizon) {
      items.push({ level: "info", icon: "repeat", title: `${r.title} due ${relativeDay(next).toLowerCase()}`, message: `${formatMoney(r.amount)} · added automatically`, href: "#/recurring" });
    }
  });

  state.goals.forEach(g => {
    if (!g.targetDate || g.saved >= g.target) return;
    const d = daysBetween(today, g.targetDate);
    if (d >= 0 && d <= 14) items.push({ level: "info", icon: "target", title: `${g.name} goal due in ${d} day(s)`, message: `${formatMoney(g.target - g.saved)} still to save`, href: "#/goals" });
  });

  if (dailyReminderDue(state)) {
    items.push({ level: "info", icon: "bell", title: "Log today's expenses", message: "You haven't added anything today.", href: "#/transactions" });
  }
  return items;
}

function dailyReminderDue(state) {
  const p = state.profile;
  if (!p?.reminderEnabled) return false;
  const now = new Date();
  const [h, m] = (p.reminderTime || "21:00").split(":").map(Number);
  if (now.getHours() * 60 + now.getMinutes() < h * 60 + m) return false;
  return !state.transactions.some(t => t.date === todayStr());
}

/** Checks every minute while the app is open; notifies once per day. */
export function startReminders() {
  const tick = () => {
    const state = getState();
    if (!state.user || !dailyReminderDue(state)) return;
    const key = `daily-reminder:${state.user.uid}:${todayStr()}`;
    if (store.get(key)) return;
    store.set(key, "1");
    toast("You haven't logged any expenses today. Take a minute to add them.", "info", { title: "Daily reminder", timeout: 10000 });
    if ("Notification" in window && Notification.permission === "granted") {
      try { new Notification("Paisa · Daily reminder", { body: "Don't forget to log today's expenses." }); } catch { /* some mobile browsers require a service worker */ }
    }
  };
  setTimeout(tick, 3000);
  setInterval(tick, 60 * 1000);
}
