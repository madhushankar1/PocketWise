/**
 * Pure financial calculations. No DOM, no Firebase — easy to test and reuse
 * (dashboard, analytics, reports and insights all use these).
 */
import { BUDGET_WARN_PCT } from "./constants.js";
import {
  sumBy, round2, percent, toDateStr, addDays, startOfWeek, monthKey, monthLabel,
  formatDate, todayStr, getPeriodRange, daysInMonth
} from "./utils.js";

export const inRange = (tx, start, end) => tx.date >= start && tx.date <= end;
export const filterRange = (txs, start, end) => txs.filter(t => inRange(t, start, end));

export function totals(txs) {
  const income = sumBy(txs.filter(t => t.type === "income"), t => t.amount);
  const expense = sumBy(txs.filter(t => t.type === "expense"), t => t.amount);
  return { income, expense, net: round2(income - expense), count: txs.length };
}

/** [{ id, total, count, share }] sorted by total desc. */
export function byCategory(txs, type = "expense") {
  const map = new Map();
  txs.filter(t => t.type === type).forEach(t => {
    const e = map.get(t.category) || { id: t.category, total: 0, count: 0 };
    e.total += Number(t.amount) || 0; e.count++;
    map.set(t.category, e);
  });
  const list = [...map.values()].map(e => ({ ...e, total: round2(e.total) }));
  const grand = sumBy(list, e => e.total);
  return list.map(e => ({ ...e, share: percent(e.total, grand) })).sort((a, b) => b.total - a.total);
}

/** Last `count` months ending at ref month: [{ key, label, income, expense, savings }] */
export function monthlySeries(txs, count = 12, ref = new Date()) {
  const keys = [];
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(ref.getFullYear(), ref.getMonth() - i, 1);
    keys.push(toDateStr(d).slice(0, 7));
  }
  const map = Object.fromEntries(keys.map(k => [k, { key: k, label: monthLabel(k), income: 0, expense: 0 }]));
  txs.forEach(t => {
    const row = map[monthKey(t.date)];
    if (row) row[t.type] += Number(t.amount) || 0;
  });
  return keys.map(k => {
    const r = map[k];
    return { ...r, income: round2(r.income), expense: round2(r.expense), savings: round2(r.income - r.expense) };
  });
}

/** Last `count` weeks (Mon–Sun) of expenses: [{ start, end, label, expense }] */
export function weeklySeries(txs, count = 8, ref = new Date()) {
  const thisWeek = startOfWeek(ref);
  const weeks = [];
  for (let i = count - 1; i >= 0; i--) {
    const s = addDays(thisWeek, -7 * i);
    const start = toDateStr(s), end = toDateStr(addDays(s, 6));
    weeks.push({ start, end, label: formatDate(start, { day: "numeric", month: "short" }), expense: 0 });
  }
  txs.forEach(t => {
    if (t.type !== "expense") return;
    const w = weeks.find(x => inRange(t, x.start, x.end));
    if (w) w.expense += Number(t.amount) || 0;
  });
  return weeks.map(w => ({ ...w, expense: round2(w.expense) }));
}

/** { 'YYYY-MM-DD': { income, expense, count } } */
export function dailyMap(txs) {
  const map = {};
  txs.forEach(t => {
    const d = map[t.date] || (map[t.date] = { income: 0, expense: 0, count: 0 });
    d[t.type] += Number(t.amount) || 0; d.count++;
  });
  return map;
}

export function budgetLevel(spent, budget) {
  if (!budget) return "none";
  const p = percent(spent, budget);
  if (p > 100) return "over";
  if (p >= BUDGET_WARN_PCT) return "warn";
  return "ok";
}

/** Overall + per-category budget status for the month containing `ref`. */
export function budgetStatus({ profile, budgets, transactions }, ref = new Date()) {
  const { start, end } = getPeriodRange("month", ref);
  const monthTx = filterRange(transactions, start, end).filter(t => t.type === "expense");
  const spent = sumBy(monthTx, t => t.amount);
  const budget = Number(profile?.monthlyBudget) || 0;
  const daysTotal = daysInMonth(ref.getFullYear(), ref.getMonth());
  const daysLeft = daysTotal - ref.getDate() + 1;
  const overall = {
    budget, spent, remaining: round2(budget - spent), pct: percent(spent, budget),
    level: budgetLevel(spent, budget), daysLeft,
    dailyAllowance: budget > spent ? round2((budget - spent) / daysLeft) : 0
  };
  const spentByCat = Object.fromEntries(byCategory(monthTx).map(c => [c.id, c.total]));
  const categories = Object.entries(budgets || {})
    .filter(([, amt]) => Number(amt) > 0)
    .map(([id, amt]) => {
      const s = spentByCat[id] || 0;
      return { id, budget: Number(amt), spent: s, remaining: round2(amt - s), pct: percent(s, amt), level: budgetLevel(s, amt) };
    })
    .sort((a, b) => b.pct - a.pct);
  return { overall, categories, monthKey: start.slice(0, 7) };
}

/** No-spend days within [start, end], only counting days from `since` up to today. */
export function noSpendStats(txs, start, end, since) {
  const expenseDays = new Set(txs.filter(t => t.type === "expense").map(t => t.date));
  const today = todayStr();
  const from = since && since > start ? since : start;
  const to = end < today ? end : today;
  const days = [];
  for (let d = new Date(from + "T00:00:00"); toDateStr(d) <= to; d = addDays(d, 1)) {
    const s = toDateStr(d);
    days.push({ date: s, noSpend: !expenseDays.has(s) });
  }
  // Current streak counts back from yesterday (today isn't finished yet) — today counts if still no-spend.
  let streak = 0;
  for (let d = new Date(); ; d = addDays(d, -1)) {
    const s = toDateStr(d);
    if (since && s < since) break;
    if (expenseDays.has(s)) break;
    streak++;
    if (streak > 3650) break;
  }
  return { count: days.filter(d => d.noSpend).length, tracked: days.length, streak, days };
}
