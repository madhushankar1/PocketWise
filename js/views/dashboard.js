/** Dashboard: period summary cards, budget progress, category doughnut, recent transactions, insights. */
import { $, getPeriodRange, formatMoney, todayStr, percent, escapeHtml, relativeDay } from "../utils.js";
import { getState, getCategory } from "../state.js";
import { filterRange, totals, byCategory, budgetStatus } from "../calc.js";
import { txRowHtml, insightItemHtml } from "../components.js";
import { emptyState, loadingBlock, progressBar, setSegmented } from "../ui.js";
import { renderChart } from "../charts.js";
import { getInsights } from "../insights.js";
import { nextOccurrence } from "../recurring-engine.js";
import { handleTxAction, openTransactionForm } from "./transaction-form.js";

const PERIOD_LABEL = { day: "Today's", week: "This week's", month: "This month's", year: "This year's" };
let period = "month";
try { period = localStorage.getItem("dash-period") || "month"; } catch { /* ignore */ }

export function init() {
  const seg = $("#dash-period");
  setSegmented(seg, period);
  seg.addEventListener("click", e => {
    const b = e.target.closest("button[data-value]");
    if (!b) return;
    period = b.dataset.value;
    try { localStorage.setItem("dash-period", period); } catch { /* ignore */ }
    setSegmented(seg, period);
    render();
  });
  $("#dash-recent").addEventListener("click", handleTxAction);
  $("#dash-recent").addEventListener("click", e => { if (e.target.closest("[data-add-first]")) openTransactionForm(); });
}

export function render() {
  const state = getState();
  const name = (state.profile?.displayName || "").split(" ")[0];
  const h = new Date().getHours();
  const greet = h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
  $("#dash-greeting").textContent = `${greet}${name ? `, ${name}` : ""} 👋`;

  const range = getPeriodRange(period);
  $("#dash-range-label").textContent = `Showing ${range.label}`;

  if (!state.loaded.transactions) {
    $("#dash-recent").innerHTML = loadingBlock();
    return;
  }

  const txs = state.transactions;
  const pt = totals(filterRange(txs, range.start, range.end));
  const all = totals(txs);
  const today = todayStr();
  const todayT = totals(filterRange(txs, today, today));

  $("#dash-income").textContent = formatMoney(pt.income);
  $("#dash-income-sub").textContent = `${PERIOD_LABEL[period]} income`;
  $("#dash-expense").textContent = formatMoney(pt.expense);
  $("#dash-expense-sub").textContent = `${PERIOD_LABEL[period]} expenses`;
  const bal = $("#dash-balance");
  bal.textContent = formatMoney(all.net);
  bal.classList.toggle("expense-text", all.net < 0);

  const savingsLabel = { day: "Today's savings", week: "Weekly savings", month: "Monthly savings", year: "Yearly savings" }[period];
  $("#dash-savings-label").textContent = savingsLabel;
  const sav = $("#dash-savings");
  sav.textContent = formatMoney(pt.net);
  sav.classList.toggle("income-text", pt.net > 0);
  sav.classList.toggle("expense-text", pt.net < 0);
  $("#dash-savings-sub").textContent = pt.income > 0 ? `${Math.round(percent(pt.net, pt.income))}% of income saved` : "No income in this period";

  $("#dash-today").textContent = formatMoney(todayT.expense);
  const todayCount = filterRange(txs, today, today).filter(t => t.type === "expense").length;
  $("#dash-today-sub").textContent = todayCount ? `${todayCount} expense${todayCount > 1 ? "s" : ""} today` : "No spending yet today 🎉";

  renderBudget(state);
  renderCategoryChart(filterRange(txs, range.start, range.end), range);
  renderRecent(txs);
  renderInsights(state);
  renderUpcoming(state);
}

function renderBudget(state) {
  const { overall: o } = budgetStatus(state);
  const alerts = $("#dash-alerts");
  if (!o.budget) {
    $("#dash-budget").innerHTML = emptyState("wallet", "No budget set", "Set a monthly spending limit to track progress and get warnings.", `<a class="btn btn-primary btn-sm" href="#/budget">Set budget</a>`);
    alerts.innerHTML = "";
    return;
  }
  const msg = o.level === "over" ? `You've exceeded your budget by ${formatMoney(-o.remaining)}.`
    : o.level === "warn" ? `You've used ${Math.round(o.pct)}% of your monthly budget.` : "";
  alerts.innerHTML = msg ? `<div class="alert alert-${o.level === "over" ? "danger" : "warn"}"><strong>${o.level === "over" ? "Budget exceeded" : "Budget warning"}</strong> ${escapeHtml(msg)} <a href="#/budget">Review budget</a></div>` : "";
  $("#dash-budget").innerHTML = `
    <div class="budget-figures">
      <div><span>Spent</span><strong>${formatMoney(o.spent)}</strong></div>
      <div><span>Budget</span><strong>${formatMoney(o.budget)}</strong></div>
      <div><span>${o.remaining >= 0 ? "Remaining" : "Over by"}</span><strong class="${o.remaining >= 0 ? "income-text" : "expense-text"}">${formatMoney(Math.abs(o.remaining))}</strong></div>
    </div>
    ${progressBar(o.pct, o.level)}
    <p class="muted small">${Math.round(o.pct)}% used · ${o.daysLeft} day(s) left${o.dailyAllowance ? ` · ~${formatMoney(o.dailyAllowance)}/day available` : ""}</p>`;
}

function renderCategoryChart(txs, range) {
  const cats = byCategory(txs).slice(0, 8);
  $("#dash-cat-label").textContent = range.label;
  const empty = $("#dash-cat-empty");
  const wrap = $("#dash-cat-chart").parentElement;
  if (!cats.length) {
    wrap.hidden = true;
    empty.innerHTML = emptyState("pie", "No expenses in this period", "Your spending breakdown will appear here.");
    return;
  }
  wrap.hidden = false;
  empty.innerHTML = "";
  renderChart("dash-cat-chart", {
    type: "doughnut",
    data: {
      labels: cats.map(c => getCategory(c.id).name),
      datasets: [{ data: cats.map(c => c.total), backgroundColor: cats.map(c => getCategory(c.id).color), borderWidth: 0 }]
    },
    options: { maintainAspectRatio: false, cutout: "62%", plugins: { legend: { position: "right" } } }
  });
}

function renderRecent(txs) {
  const el = $("#dash-recent");
  el.innerHTML = txs.length
    ? txs.slice(0, 6).map(t => txRowHtml(t)).join("")
    : emptyState("list", "No transactions yet", "Add your first income or expense to get started.", `<button class="btn btn-primary btn-sm" data-add-first>Add transaction</button>`);
}

async function renderInsights(state) {
  const list = await getInsights(state, 3);
  $("#dash-insights").innerHTML = list.map(insightItemHtml).join("");
}

function renderUpcoming(state) {
  const today = todayStr();
  const upcoming = state.recurring.filter(r => r.active)
    .map(r => ({ r, next: nextOccurrence(r, today) }))
    .filter(x => x.next)
    .sort((a, b) => a.next.localeCompare(b.next))
    .slice(0, 3);
  $("#dash-upcoming").innerHTML = upcoming.length ? `<h4 class="subhead">Upcoming bills</h4>${upcoming.map(({ r, next }) =>
    `<div class="mini-row"><span>${getCategory(r.category).icon} ${escapeHtml(r.title)}</span><span class="muted">${relativeDay(next)}</span><strong class="${r.type}-text">${formatMoney(r.amount)}</strong></div>`).join("")}` : "";
}
