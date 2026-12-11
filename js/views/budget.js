/** Monthly budget + per-category budgets with 80% warnings and exceeded alerts. */
import { $, formatMoney, validateAmount, parseAmount, showFormErrors, getPeriodRange, escapeHtml, percent } from "../utils.js";
import { getState, getCategory, allCategories } from "../state.js";
import { budgetStatus, byCategory, filterRange } from "../calc.js";
import { setMonthlyBudget, setCategoryBudget } from "../db.js";
import { progressBar, promptDialog, toast, withButton, emptyState, loadingBlock } from "../ui.js";
import { friendlyError } from "../utils.js";

export function init() {
  const form = $("#budget-form");
  form.addEventListener("submit", async e => {
    e.preventDefault();
    const raw = form.elements.amount.value;
    const err = validateAmount(raw, { allowZero: true });
    showFormErrors(form, err ? { amount: err } : {});
    if (err) return;
    const amount = parseAmount(raw);
    await withButton(form.querySelector("button[type=submit]"), () => setMonthlyBudget(amount),
      { success: amount ? `Monthly budget set to ${formatMoney(amount)}` : "Monthly budget removed" });
  });

  $("#budget-categories").addEventListener("click", async e => {
    const btn = e.target.closest("[data-budget-cat]");
    if (!btn) return;
    const id = btn.dataset.budgetCat;
    const cat = getCategory(id);
    const current = getState().budgets[id] || "";
    const value = await promptDialog({
      title: `${cat.icon} ${cat.name} budget`,
      message: "Monthly limit for this category. Leave empty or 0 to remove it.",
      label: "Monthly limit", type: "number", value: current, placeholder: "e.g. 3000",
      validate: v => (v === "" ? null : validateAmount(v, { allowZero: true }))
    });
    if (value === null) return;
    const amount = value === "" ? 0 : parseAmount(value);
    try {
      await setCategoryBudget(id, amount);
      toast(amount ? `${cat.name} budget set to ${formatMoney(amount)}` : `${cat.name} budget removed`, "success");
    } catch (err) { toast(friendlyError(err), "error"); }
  });
}

export function render() {
  const state = getState();
  const range = getPeriodRange("month");
  $("#budget-month").textContent = range.label;
  const form = $("#budget-form");
  if (document.activeElement !== form.elements.amount) {
    form.elements.amount.value = state.profile?.monthlyBudget || "";
  }
  if (!state.loaded.transactions) { $("#budget-overview").innerHTML = loadingBlock(); return; }

  const status = budgetStatus(state);
  const o = status.overall;
  if (!o.budget) {
    $("#budget-overview").innerHTML = emptyState("wallet", "No monthly budget yet", "Enter an amount above, e.g. 10000, to start tracking.");
  } else {
    const msg = o.level === "over" ? `<div class="alert alert-danger"><strong>Budget exceeded.</strong> You're ${formatMoney(-o.remaining)} over your limit.</div>`
      : o.level === "warn" ? `<div class="alert alert-warn"><strong>Heads up:</strong> ${Math.round(o.pct)}% of your budget is used.</div>` : "";
    $("#budget-overview").innerHTML = `${msg}
      <div class="budget-figures">
        <div><span>Total budget</span><strong>${formatMoney(o.budget)}</strong></div>
        <div><span>Spent</span><strong class="expense-text">${formatMoney(o.spent)}</strong></div>
        <div><span>${o.remaining >= 0 ? "Remaining" : "Over by"}</span><strong class="${o.remaining >= 0 ? "income-text" : "expense-text"}">${formatMoney(Math.abs(o.remaining))}</strong></div>
      </div>
      ${progressBar(o.pct, o.level)}
      <p class="muted small">${Math.round(o.pct)}% used</p>`;
  }

  // Health card
  const exp = byCategory(filterRange(state.transactions, range.start, range.end));
  const elapsed = new Date().getDate();
  const health = [];
  if (o.budget) {
    const expectedPct = percent(elapsed, elapsed + o.daysLeft - 1);
    health.push(row("Days left this month", `${o.daysLeft}`));
    health.push(row("Safe to spend per day", o.dailyAllowance ? formatMoney(o.dailyAllowance) : "—"));
    health.push(row("Budget used vs month elapsed", `${Math.round(o.pct)}% / ${Math.round(expectedPct)}%`,
      o.pct > expectedPct + 5 ? "expense-text" : "income-text"));
  }
  health.push(row("Categories with budgets", String(status.categories.length)));
  health.push(row("Categories over budget", String(status.categories.filter(c => c.level === "over").length), status.categories.some(c => c.level === "over") ? "expense-text" : ""));
  if (exp[0]) health.push(row("Biggest category", `${getCategory(exp[0].id).icon} ${escapeHtml(getCategory(exp[0].id).name)}`));
  $("#budget-health").innerHTML = `<div class="kv-list">${health.join("")}</div>`;

  // Category budgets list (every expense category)
  const spent = Object.fromEntries(exp.map(c => [c.id, c.total]));
  const statusMap = Object.fromEntries(status.categories.map(c => [c.id, c]));
  const cats = allCategories("expense").sort((a, b) =>
    (statusMap[b.id] ? 1 : 0) - (statusMap[a.id] ? 1 : 0) || (spent[b.id] || 0) - (spent[a.id] || 0));
  $("#budget-categories").innerHTML = cats.map(c => {
    const s = statusMap[c.id];
    const sp = spent[c.id] || 0;
    return `<div class="budget-cat ${s ? `level-${s.level}` : ""}">
      <div class="budget-cat-head">
        <span class="cat-icon" style="--c:${c.color}">${c.icon}</span>
        <div class="grow"><strong>${escapeHtml(c.name)}</strong>
          <small class="muted">${s ? `${formatMoney(sp)} of ${formatMoney(s.budget)} · ${s.remaining >= 0 ? `${formatMoney(s.remaining)} left` : `${formatMoney(-s.remaining)} over`}` : `${formatMoney(sp)} spent · no limit`}</small>
        </div>
        <button class="btn btn-ghost btn-sm" data-budget-cat="${escapeHtml(c.id)}">${s ? "Edit" : "Set limit"}</button>
      </div>
      ${s ? progressBar(s.pct, s.level) : ""}
    </div>`;
  }).join("");
}

const row = (k, v, cls = "") => `<div class="kv"><span>${k}</span><strong class="${cls}">${v}</strong></div>`;
