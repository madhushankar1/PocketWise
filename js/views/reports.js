/** Reports: daily / weekly / monthly / yearly / category-wise, with PDF and Excel export. */
import { $, $$, escapeHtml, formatMoney, formatMoneyPlain, getPeriodRange, parseDate, todayStr, formatDate, paymentLabel, loadScript, isValidDateStr, round2 } from "../utils.js";
import { getState, getCategory } from "../state.js";
import { filterRange, totals, byCategory, dailyMap } from "../calc.js";
import { emptyState, withButton, toast, loadingBlock } from "../ui.js";

const LIBS = {
  jspdf: "https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js",
  autotable: "https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js",
  xlsx: "https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js"
};
const TITLES = {
  day: "Daily Expense Report", week: "Weekly Expense Report", month: "Monthly Financial Report",
  year: "Yearly Expense Report", category: "Category-wise Expense Report"
};

export function init() {
  const now = new Date();
  $("#rep-date").value = todayStr();
  $("#rep-month").value = todayStr().slice(0, 7);
  $("#rep-from").value = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`;
  $("#rep-to").value = todayStr();
  ["#rep-type", "#rep-date", "#rep-month", "#rep-year", "#rep-from", "#rep-to"].forEach(s => $(s).addEventListener("change", render));
  $("#rep-pdf").addEventListener("click", e => exportReport("pdf", e.currentTarget));
  $("#rep-xlsx").addEventListener("click", e => exportReport("xlsx", e.currentTarget));
}

function fillYears() {
  const sel = $("#rep-year");
  const years = new Set([new Date().getFullYear()]);
  getState().transactions.forEach(t => years.add(Number(t.date.slice(0, 4))));
  const list = [...years].sort((a, b) => b - a);
  const keep = sel.value || String(new Date().getFullYear());
  sel.innerHTML = list.map(y => `<option>${y}</option>`).join("");
  sel.value = list.includes(Number(keep)) ? keep : String(list[0]);
}

/** Builds the report model for the current controls. */
function buildReport() {
  const type = $("#rep-type").value;
  let range;
  if (type === "day" || type === "week") {
    const d = $("#rep-date").value;
    if (!isValidDateStr(d)) return { error: "Choose a valid date." };
    range = getPeriodRange(type, parseDate(d));
  } else if (type === "month") {
    const m = $("#rep-month").value;
    if (!/^\d{4}-\d{2}$/.test(m)) return { error: "Choose a month." };
    range = getPeriodRange("month", parseDate(`${m}-01`));
  } else if (type === "year") {
    range = getPeriodRange("year", new Date(Number($("#rep-year").value), 0, 1));
  } else {
    const from = $("#rep-from").value, to = $("#rep-to").value;
    if (!isValidDateStr(from) || !isValidDateStr(to)) return { error: "Choose both dates." };
    if (from > to) return { error: "“From” date must be before “To” date." };
    range = { start: from, end: to, label: `${formatDate(from)} – ${formatDate(to)}` };
  }
  const txs = filterRange(getState().transactions, range.start, range.end).slice().sort((a, b) => a.date.localeCompare(b.date));
  const expenseOnly = type !== "month";
  const rows = expenseOnly ? txs.filter(t => t.type === "expense") : txs;
  const t = totals(txs);
  const cats = byCategory(txs);
  const days = Object.entries(dailyMap(txs)).sort((a, b) => a[0].localeCompare(b[0]));
  return { type, title: TITLES[type], range, rows, totals: t, cats, days, expenseOnly };
}

export function render() {
  const state = getState();
  const type = $("#rep-type").value;
  $$("[data-rep]").forEach(el => { el.hidden = !el.dataset.rep.split(" ").includes(type); });
  if (!state.loaded.transactions) { $("#rep-preview").innerHTML = loadingBlock(); return; }
  fillYears();
  const r = buildReport();
  if (r.error) { $("#rep-preview").innerHTML = `<div class="card">${emptyState("calendar", "Check the period", r.error)}</div>`; return; }

  const t = r.totals;
  const summary = `<div class="summary-strip">
    <div><span>Expenses</span><strong class="expense-text">${formatMoney(t.expense)}</strong></div>
    <div><span>Income</span><strong class="income-text">${formatMoney(t.income)}</strong></div>
    <div><span>Net savings</span><strong class="${t.net < 0 ? "expense-text" : "income-text"}">${formatMoney(t.net)}</strong></div>
    <div><span>Transactions</span><strong>${r.rows.length}</strong></div>
  </div>`;
  const catTable = r.cats.length ? `<table class="table"><thead><tr><th>Category</th><th class="num">Transactions</th><th class="num">Amount</th><th class="num">Share</th></tr></thead><tbody>
    ${r.cats.map(c => { const cat = getCategory(c.id); return `<tr><td>${cat.icon} ${escapeHtml(cat.name)}</td><td class="num">${c.count}</td><td class="num">${formatMoney(c.total, { decimals: 2 })}</td><td class="num">${c.share.toFixed(1)}%</td></tr>`; }).join("")}
    </tbody></table>` : `<p class="muted">No expenses in this period.</p>`;
  const txTable = r.type === "category" ? "" : (r.rows.length ? `<div class="table-wrap"><table class="table"><thead><tr><th>Date</th><th>Title</th><th>Category</th><th>Payment</th>${r.expenseOnly ? "" : "<th>Type</th>"}<th class="num">Amount</th></tr></thead><tbody>
    ${r.rows.map(x => `<tr><td>${formatDate(x.date)}</td><td>${escapeHtml(x.title)}</td><td>${escapeHtml(getCategory(x.category).name)}</td><td>${paymentLabel(x.paymentMethod)}</td>${r.expenseOnly ? "" : `<td><span class="pill pill-${x.type === "income" ? "success" : "danger"}">${x.type}</span></td>`}<td class="num ${x.type}-text">${formatMoney(x.amount, { decimals: 2 })}</td></tr>`).join("")}
    </tbody></table></div>` : `<p class="muted">No transactions in this period.</p>`);

  $("#rep-preview").innerHTML = `
    <div class="card report-head"><div><h3>${r.title}</h3><p class="muted">${escapeHtml(r.range.label)}</p></div></div>
    ${summary}
    <div class="card"><div class="card-head"><h3>Expenses by category</h3></div>${catTable}</div>
    ${txTable ? `<div class="card"><div class="card-head"><h3>${r.expenseOnly ? "Expenses" : "Transactions"}</h3></div>${txTable}</div>` : ""}`;
}

async function exportReport(kind, button) {
  const r = buildReport();
  if (r.error) return toast(r.error, "error");
  if (!r.rows.length && !r.cats.length) return toast("Nothing to export for this period.", "warning");
  const fileBase = `${r.title.replace(/\s+/g, "-")}_${r.range.start}_to_${r.range.end}`;
  await withButton(button, async () => {
    if (kind === "pdf") {
      await loadScript(LIBS.jspdf);
      await loadScript(LIBS.autotable);
      exportPdf(r, fileBase);
    } else {
      await loadScript(LIBS.xlsx);
      exportXlsx(r, fileBase);
    }
  }, { success: `${kind === "pdf" ? "PDF" : "Excel"} report downloaded`, loadingText: "Preparing…" });
}

function exportPdf(r, fileBase) {
  const { jsPDF } = window.jspdf;
  const pdf = new jsPDF({ unit: "pt", format: "a4" });
  const user = getState().profile?.displayName || getState().user?.email || "";
  const navy = [30, 58, 138];
  pdf.setFillColor(...navy); pdf.rect(0, 0, 595, 70, "F");
  pdf.setTextColor(255); pdf.setFontSize(18); pdf.text(r.title, 40, 38);
  pdf.setFontSize(10); pdf.text(`${r.range.label}  ·  ${user}`, 40, 56);
  pdf.setTextColor(30);
  const t = r.totals;
  pdf.autoTable({
    startY: 90, theme: "grid", head: [["Total expenses", "Total income", "Net savings", "Transactions"]],
    body: [[formatMoneyPlain(t.expense), formatMoneyPlain(t.income), formatMoneyPlain(t.net), String(r.rows.length)]],
    headStyles: { fillColor: navy }, styles: { fontSize: 10 }
  });
  pdf.autoTable({
    startY: pdf.lastAutoTable.finalY + 20, head: [["Category", "Count", "Amount", "Share"]],
    body: r.cats.map(c => [getCategory(c.id).name, c.count, formatMoneyPlain(c.total), `${c.share.toFixed(1)}%`]),
    headStyles: { fillColor: navy }, styles: { fontSize: 9 }, columnStyles: { 1: { halign: "right" }, 2: { halign: "right" }, 3: { halign: "right" } }
  });
  if (r.type !== "category" && r.rows.length) {
    pdf.autoTable({
      startY: pdf.lastAutoTable.finalY + 20,
      head: [["Date", "Title", "Category", "Payment", "Type", "Amount"]],
      body: r.rows.map(x => [x.date, x.title, getCategory(x.category).name, paymentLabel(x.paymentMethod), x.type, formatMoneyPlain(x.amount)]),
      headStyles: { fillColor: navy }, styles: { fontSize: 8, cellPadding: 4 }, columnStyles: { 5: { halign: "right" } }
    });
  }
  const pages = pdf.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    pdf.setPage(i); pdf.setFontSize(8); pdf.setTextColor(120);
    pdf.text(`Generated ${new Date().toLocaleString("en-IN")} · Page ${i} of ${pages}`, 40, 820);
  }
  pdf.save(`${fileBase}.pdf`);
}

function exportXlsx(r, fileBase) {
  const XLSX = window.XLSX;
  const wb = XLSX.utils.book_new();
  const cur = getState().profile?.currency || "INR";
  const t = r.totals;
  const summary = XLSX.utils.aoa_to_sheet([
    [r.title], [r.range.label], [],
    ["Metric", `Amount (${cur})`],
    ["Total expenses", t.expense], ["Total income", t.income], ["Net savings", t.net], ["Transactions", r.rows.length]
  ]);
  summary["!cols"] = [{ wch: 24 }, { wch: 18 }];
  XLSX.utils.book_append_sheet(wb, summary, "Summary");
  const cats = XLSX.utils.json_to_sheet(r.cats.map(c => ({
    Category: getCategory(c.id).name, Transactions: c.count, [`Amount (${cur})`]: c.total, "Share %": round2(c.share)
  })));
  cats["!cols"] = [{ wch: 24 }, { wch: 14 }, { wch: 16 }, { wch: 10 }];
  XLSX.utils.book_append_sheet(wb, cats, "By category");
  if (r.type !== "category") {
    const tx = XLSX.utils.json_to_sheet(r.rows.map(x => ({
      Date: x.date, Title: x.title, Type: x.type, Category: getCategory(x.category).name,
      "Payment method": paymentLabel(x.paymentMethod), [`Amount (${cur})`]: x.amount, Description: x.description || ""
    })));
    tx["!cols"] = [{ wch: 12 }, { wch: 30 }, { wch: 9 }, { wch: 20 }, { wch: 15 }, { wch: 14 }, { wch: 30 }];
    XLSX.utils.book_append_sheet(wb, tx, "Transactions");
  }
  const daily = XLSX.utils.json_to_sheet(r.days.map(([date, d]) => ({ Date: date, Income: round2(d.income), Expenses: round2(d.expense) })));
  XLSX.utils.book_append_sheet(wb, daily, "Daily totals");
  XLSX.writeFile(wb, `${fileBase}.xlsx`);
}
