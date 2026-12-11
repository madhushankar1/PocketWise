/** Transaction history: search, filters, sorting, totals for the selection, edit/delete. */
import { $, $$, debounce, formatMoney, escapeHtml } from "../utils.js";
import { getState, allCategories } from "../state.js";
import { totals } from "../calc.js";
import { txRowHtml } from "../components.js";
import { emptyState, loadingBlock } from "../ui.js";
import { handleTxAction, openTransactionForm } from "./transaction-form.js";

const PAGE = 50;
let shown = PAGE;
const filters = { q: "", type: "", category: "", from: "", to: "", sort: "date-desc" };

export function init() {
  const onChange = () => { readFilters(); shown = PAGE; render(); };
  $("#tx-search").addEventListener("input", debounce(onChange, 200));
  ["#tx-type", "#tx-category", "#tx-from", "#tx-to", "#tx-sort"].forEach(s => $(s).addEventListener("change", onChange));
  $("#tx-type").addEventListener("change", () => fillCategoryFilter());
  $("#tx-reset").addEventListener("click", () => {
    $("#tx-search").value = ""; $("#tx-type").value = ""; $("#tx-category").value = "";
    $("#tx-from").value = ""; $("#tx-to").value = ""; $("#tx-sort").value = "date-desc";
    onChange();
  });
  $("#tx-more").addEventListener("click", () => { shown += PAGE; render(); });
  $("#tx-list").addEventListener("click", e => {
    if (e.target.closest("[data-add-first]")) return openTransactionForm();
    handleTxAction(e);
  });
}

function readFilters() {
  filters.q = $("#tx-search").value.trim().toLowerCase();
  filters.type = $("#tx-type").value;
  filters.category = $("#tx-category").value;
  filters.from = $("#tx-from").value;
  filters.to = $("#tx-to").value;
  filters.sort = $("#tx-sort").value;
}

function fillCategoryFilter() {
  const sel = $("#tx-category");
  const keep = sel.value;
  const type = $("#tx-type").value;
  const cats = allCategories(type || undefined);
  sel.innerHTML = `<option value="">All categories</option>` +
    cats.map(c => `<option value="${escapeHtml(c.id)}">${c.icon} ${escapeHtml(c.name)}</option>`).join("");
  sel.value = cats.some(c => c.id === keep) ? keep : "";
  filters.category = sel.value;
}

export function applyFilters(list, f) {
  let out = list.filter(t =>
    (!f.q || t.title.toLowerCase().includes(f.q)) &&
    (!f.type || t.type === f.type) &&
    (!f.category || t.category === f.category) &&
    (!f.from || t.date >= f.from) &&
    (!f.to || t.date <= f.to));
  const [key, dir] = f.sort.split("-");
  const m = dir === "asc" ? 1 : -1;
  out = out.slice().sort((a, b) => key === "amount"
    ? (a.amount - b.amount) * m || b.date.localeCompare(a.date)
    : a.date.localeCompare(b.date) * m || ((a.createdAt?.seconds || 0) - (b.createdAt?.seconds || 0)) * m);
  return out;
}

export function render() {
  const state = getState();
  fillCategoryFilter();
  const listEl = $("#tx-list");
  if (!state.loaded.transactions) { listEl.innerHTML = loadingBlock("Loading transactions…"); return; }

  const invalidRange = filters.from && filters.to && filters.from > filters.to;
  $$("#tx-from, #tx-to").forEach(i => i.classList.toggle("invalid", !!invalidRange));

  const list = applyFilters(state.transactions, filters);
  const t = totals(list);
  $("#tx-sum-income").textContent = formatMoney(t.income);
  $("#tx-sum-expense").textContent = formatMoney(t.expense);
  const net = $("#tx-sum-net");
  net.textContent = formatMoney(t.net);
  net.className = t.net < 0 ? "expense-text" : t.net > 0 ? "income-text" : "";
  $("#tx-sum-count").textContent = String(t.count);

  if (!state.transactions.length) {
    listEl.innerHTML = emptyState("list", "No transactions yet", "Everything you add will show up here.", `<button class="btn btn-primary btn-sm" data-add-first>Add transaction</button>`);
  } else if (invalidRange) {
    listEl.innerHTML = emptyState("calendar", "Check the date range", "The “From” date must be before the “To” date.");
  } else if (!list.length) {
    listEl.innerHTML = emptyState("search", "No matches", "Try changing your search or filters.");
  } else {
    listEl.innerHTML = list.slice(0, shown).map(tx => txRowHtml(tx)).join("");
  }
  $("#tx-more").hidden = list.length <= shown;
}
