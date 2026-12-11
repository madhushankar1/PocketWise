/** Calendar view of daily spending with no-spend day tracking. */
import { $, formatMoney, toDateStr, todayStr, getPeriodRange, formatDate, daysInMonth } from "../utils.js";
import { getState } from "../state.js";
import { filterRange, dailyMap, noSpendStats, totals } from "../calc.js";
import { txRowHtml } from "../components.js";
import { emptyState } from "../ui.js";
import { handleTxAction, openTransactionForm } from "./transaction-form.js";

let cursor = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
let selected = todayStr();

export function init() {
  $("#cal-prev").addEventListener("click", () => { cursor = new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1); render(); });
  $("#cal-next").addEventListener("click", () => { cursor = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1); render(); });
  $("#cal-today").addEventListener("click", () => {
    cursor = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
    selected = todayStr(); render();
  });
  $("#cal-grid").addEventListener("click", e => {
    const cell = e.target.closest("[data-date]");
    if (!cell) return;
    selected = cell.dataset.date; render();
  });
  $("#cal-day-add").addEventListener("click", () => openTransactionForm(null, { date: selected }));
  $("#cal-day-list").addEventListener("click", handleTxAction);
}

export function render() {
  const state = getState();
  if (!state.loaded.transactions) return;
  const range = getPeriodRange("month", cursor);
  $("#cal-title").textContent = range.label;
  const monthTx = filterRange(state.transactions, range.start, range.end);
  const map = dailyMap(monthTx);
  const today = todayStr();
  const since = state.profile?.startDate || today;
  const firstTx = state.transactions.length ? state.transactions[state.transactions.length - 1].date : since;
  const trackFrom = firstTx < since ? firstTx : since;
  const ns = noSpendStats(state.transactions, range.start, range.end, trackFrom);
  const nsSet = new Set(ns.days.filter(d => d.noSpend).map(d => d.date));

  // Stats
  $("#cal-nospend").textContent = String(ns.count);
  $("#cal-nospend-sub").textContent = ns.tracked ? `out of ${ns.tracked} tracked day(s)` : "No days tracked yet";
  $("#cal-streak").textContent = String(ns.streak);
  const t = totals(monthTx);
  $("#cal-total").textContent = formatMoney(t.expense);
  $("#cal-total-sub").textContent = `Income ${formatMoney(t.income)}`;
  const maxDay = Object.entries(map).sort((a, b) => b[1].expense - a[1].expense)[0];
  $("#cal-max").textContent = maxDay && maxDay[1].expense ? formatMoney(maxDay[1].expense) : "—";
  $("#cal-max-sub").textContent = maxDay && maxDay[1].expense ? formatDate(maxDay[0], { weekday: "short", day: "numeric", month: "short" }) : "";

  // Grid
  const y = cursor.getFullYear(), m = cursor.getMonth();
  const lead = (new Date(y, m, 1).getDay() + 6) % 7;
  const maxExpense = Math.max(1, ...Object.values(map).map(d => d.expense));
  let html = "";
  for (let i = 0; i < lead; i++) html += `<span class="cal-cell empty"></span>`;
  for (let d = 1; d <= daysInMonth(y, m); d++) {
    const ds = toDateStr(new Date(y, m, d));
    const info = map[ds];
    const intensity = info?.expense ? 0.12 + 0.5 * (info.expense / maxExpense) : 0;
    const cls = ["cal-cell", ds === today && "today", ds === selected && "selected", nsSet.has(ds) && "nospend", ds > today && "future"].filter(Boolean).join(" ");
    html += `<button class="${cls}" data-date="${ds}" style="--heat:${intensity.toFixed(2)}" aria-label="${formatDate(ds)}">
      <span class="cal-day">${d}</span>
      ${info?.expense ? `<span class="cal-amt expense-text">${formatMoney(info.expense, { compact: true, decimals: 0 })}</span>` : ""}
      ${info?.income ? `<i class="dot dot-income"></i>` : ""}
    </button>`;
  }
  $("#cal-grid").innerHTML = html;

  // Selected day
  const dayTx = state.transactions.filter(tx => tx.date === selected);
  const dt = totals(dayTx);
  $("#cal-day-title").textContent = formatDate(selected, { weekday: "long", day: "numeric", month: "long" });
  $("#cal-day-list").innerHTML = dayTx.length
    ? `<p class="muted small">Spent ${formatMoney(dt.expense)} · Earned ${formatMoney(dt.income)}</p>${dayTx.map(tx => txRowHtml(tx)).join("")}`
    : emptyState(nsSet.has(selected) ? "check" : "calendar", nsSet.has(selected) ? "No-spend day 🎉" : "No transactions", selected > today ? "This day is in the future." : "Nothing recorded for this day.");
}
