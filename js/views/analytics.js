/** Analytics: Chart.js charts driven by live Firestore data + insights. */
import { $, getPeriodRange, formatMoney, percent, todayStr, monthLabel } from "../utils.js";
import { getState, getCategory } from "../state.js";
import { filterRange, totals, byCategory, monthlySeries, weeklySeries } from "../calc.js";
import { renderChart, chartColors, moneyTicks } from "../charts.js";
import { getInsights } from "../insights.js";
import { insightItemHtml } from "../components.js";
import { emptyState } from "../ui.js";

export function init() {
  $("#an-pie-range").addEventListener("change", render);
}

function pieRange() {
  const v = $("#an-pie-range").value;
  const now = new Date();
  if (v === "last") return getPeriodRange("month", new Date(now.getFullYear(), now.getMonth() - 1, 1));
  if (v === "year") return getPeriodRange("year", now);
  if (v === "all") return { start: "0000-01-01", end: "9999-12-31" };
  return getPeriodRange("month", now);
}

export async function render() {
  const state = getState();
  if (!state.loaded.transactions) return;
  if (!window.Chart) {
    // Chart.js loads (deferred) before the app module, so this only happens if the CDN is blocked.
    $("#an-insights").innerHTML = emptyState("alert", "Charts couldn't load", "Check your internet connection and reload the page.");
    return;
  }
  const txs = state.transactions;
  const c = chartColors();
  const now = new Date();
  const cur = getPeriodRange("month", now);
  const prev = getPeriodRange("month", new Date(now.getFullYear(), now.getMonth() - 1, 1));
  const curTx = filterRange(txs, cur.start, cur.end);
  const prevTx = filterRange(txs, prev.start, prev.end);
  const curT = totals(curTx), prevT = totals(prevTx);

  // KPI: highest spending category (this month)
  const curCats = byCategory(curTx);
  if (curCats.length) {
    const top = getCategory(curCats[0].id);
    $("#an-top-cat").textContent = `${top.icon} ${top.name}`;
    $("#an-top-cat-sub").textContent = `${formatMoney(curCats[0].total)} · ${Math.round(curCats[0].share)}% of this month`;
  } else {
    $("#an-top-cat").textContent = "—";
    $("#an-top-cat-sub").textContent = "No expenses this month";
  }
  // KPI: month over month
  const mom = $("#an-mom");
  if (prevT.expense > 0) {
    const ch = percent(curT.expense - prevT.expense, prevT.expense);
    mom.textContent = `${ch >= 0 ? "▲" : "▼"} ${Math.abs(Math.round(ch))}%`;
    mom.className = `stat-value ${ch > 0 ? "expense-text" : "income-text"}`;
    $("#an-mom-sub").textContent = `${formatMoney(curT.expense)} vs ${formatMoney(prevT.expense)}`;
  } else {
    mom.textContent = "—"; mom.className = "stat-value";
    $("#an-mom-sub").textContent = "No expenses last month";
  }
  // KPI: average daily spend and savings rate
  const daysSoFar = Math.max(1, Number(todayStr().slice(8, 10)));
  $("#an-avg").textContent = formatMoney(curT.expense / daysSoFar, { decimals: 0 });
  const rate = $("#an-rate");
  if (curT.income > 0) {
    const r = percent(curT.net, curT.income);
    rate.textContent = `${Math.round(r)}%`;
    rate.className = `stat-value ${r >= 0 ? "income-text" : "expense-text"}`;
    $("#an-rate-sub").textContent = `${formatMoney(curT.net)} saved this month`;
  } else {
    rate.textContent = "—"; rate.className = "stat-value";
    $("#an-rate-sub").textContent = "No income this month";
  }

  // 1. Pie – category distribution
  const pr = pieRange();
  const pieCats = byCategory(filterRange(txs, pr.start, pr.end));
  toggleEmpty("an-pie", !pieCats.length, "No expenses for this period");
  if (pieCats.length) {
    renderChart("an-pie", {
      type: "pie",
      data: {
        labels: pieCats.map(x => getCategory(x.id).name),
        datasets: [{ data: pieCats.map(x => x.total), backgroundColor: pieCats.map(x => getCategory(x.id).color), borderColor: c.surface, borderWidth: 2 }]
      },
      options: { maintainAspectRatio: false, plugins: { legend: { position: "right" } } }
    });
  }

  // 2. Bar – weekly spending
  const weeks = weeklySeries(txs, 8);
  renderChart("an-weekly", {
    type: "bar",
    data: { labels: weeks.map(w => w.label), datasets: [{ label: "Spent", data: weeks.map(w => w.expense), backgroundColor: c.expense, borderRadius: 6, maxBarThickness: 36 }] },
    options: { maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: moneyTicks }, x: { grid: { display: false } } } }
  });

  // 3. Line – income vs expenses (12 months)
  const months = monthlySeries(txs, 12);
  renderChart("an-line", {
    type: "line",
    data: {
      labels: months.map(m => m.label),
      datasets: [
        { label: "Income", data: months.map(m => m.income), borderColor: c.income, backgroundColor: c.income, tension: .35, pointRadius: 3 },
        { label: "Expenses", data: months.map(m => m.expense), borderColor: c.expense, backgroundColor: c.expense, tension: .35, pointRadius: 3 }
      ]
    },
    options: { maintainAspectRatio: false, interaction: { mode: "index", intersect: false }, scales: { y: { beginAtZero: true, ticks: moneyTicks } } }
  });

  // 4. Monthly comparison – current vs previous month by category
  const ids = [...new Set([...curCats.slice(0, 6).map(x => x.id), ...byCategory(prevTx).slice(0, 6).map(x => x.id)])].slice(0, 8);
  const prevMap = Object.fromEntries(byCategory(prevTx).map(x => [x.id, x.total]));
  const curMap = Object.fromEntries(curCats.map(x => [x.id, x.total]));
  $("#an-compare-label").textContent = `${monthLabel(prev.start.slice(0, 7), { month: "short" })} vs ${monthLabel(cur.start.slice(0, 7), { month: "short" })}`;
  toggleEmpty("an-compare", !ids.length, "Not enough data to compare yet");
  if (ids.length) {
    renderChart("an-compare", {
      type: "bar",
      data: {
        labels: ids.map(id => getCategory(id).name),
        datasets: [
          { label: "Last month", data: ids.map(id => prevMap[id] || 0), backgroundColor: c.muted, borderRadius: 4 },
          { label: "This month", data: ids.map(id => curMap[id] || 0), backgroundColor: c.primary, borderRadius: 4 }
        ]
      },
      options: { maintainAspectRatio: false, scales: { y: { beginAtZero: true, ticks: moneyTicks }, x: { grid: { display: false } } } }
    });
  }

  // 5. Savings trend
  renderChart("an-savings", {
    type: "bar",
    data: {
      labels: months.map(m => m.label),
      datasets: [{ label: "Savings", data: months.map(m => m.savings), backgroundColor: months.map(m => (m.savings >= 0 ? c.income : c.expense)), borderRadius: 6, maxBarThickness: 32 }]
    },
    options: { maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { ticks: moneyTicks }, x: { grid: { display: false } } } }
  });

  // 6. Insights
  const insights = await getInsights(state, 9);
  $("#an-insights").innerHTML = insights.map(insightItemHtml).join("");
}

function toggleEmpty(canvasId, isEmpty, text) {
  const wrap = document.getElementById(canvasId).parentElement;
  let note = wrap.nextElementSibling?.classList.contains("chart-empty") ? wrap.nextElementSibling : null;
  wrap.hidden = isEmpty;
  if (isEmpty && !note) {
    note = document.createElement("div");
    note.className = "chart-empty";
    wrap.after(note);
  }
  if (note) { note.hidden = !isEmpty; note.innerHTML = isEmpty ? emptyState("pie", text, "Add transactions to see this chart.") : ""; }
}
