/** Savings goals: create/edit/delete, add or withdraw money, progress tracking. */
import { $, escapeHtml, formatMoney, percent, validateAmount, parseAmount, showFormErrors, isValidDateStr, todayStr, daysBetween, formatDate, round2 } from "../utils.js";
import { getState } from "../state.js";
import { saveGoal, adjustGoal, deleteGoal } from "../db.js";
import { openModal, closeModal, toast, setLoading, confirmDialog, promptDialog, progressBar, emptyState, loadingBlock } from "../ui.js";
import { friendlyError } from "../utils.js";
import { icon } from "../icons.js";

const GOAL_ICONS = ["🎯", "💻", "✈️", "🏠", "🚗", "🛡️", "🎓", "💍", "📱", "🏍️", "🎁", "🏖️"];
let editingId = null;

export function init() {
  $("#goal-add").addEventListener("click", () => openGoalForm());
  $("#goal-icons").addEventListener("click", e => {
    const b = e.target.closest("button[data-icon-value]");
    if (b) selectIcon(b.dataset.iconValue);
  });
  $("#goal-form").addEventListener("submit", onSubmit);
  $("#goals-list").addEventListener("click", onAction);
}

function selectIcon(v) {
  $("#goal-form").elements.icon.value = v;
  document.querySelectorAll("#goal-icons button").forEach(b => b.classList.toggle("active", b.dataset.iconValue === v));
}

function openGoalForm(goal = null) {
  editingId = goal?.id || null;
  const form = $("#goal-form");
  form.reset();
  showFormErrors(form, {});
  $("#goal-icons").innerHTML = GOAL_ICONS.map(i => `<button type="button" data-icon-value="${i}">${i}</button>`).join("");
  form.elements.name.value = goal?.name || "";
  form.elements.target.value = goal?.target || "";
  form.elements.saved.value = goal?.saved ?? 0;
  form.elements.targetDate.value = goal?.targetDate || "";
  $("#goal-saved-field").hidden = !!goal; // saved amount is changed via Add/Withdraw when editing
  selectIcon(goal?.icon || "🎯");
  $("#goal-modal-title").textContent = goal ? "Edit goal" : "New savings goal";
  openModal("goal-modal");
}

async function onSubmit(e) {
  e.preventDefault();
  const form = e.currentTarget;
  const data = {
    name: form.elements.name.value.trim(),
    target: form.elements.target.value,
    saved: form.elements.saved.value || 0,
    targetDate: form.elements.targetDate.value,
    icon: form.elements.icon.value
  };
  const errors = {};
  if (!data.name) errors.name = "Give your goal a name";
  else if (data.name.length > 60) errors.name = "Max 60 characters";
  const tErr = validateAmount(data.target); if (tErr) errors.target = tErr;
  if (!editingId) { const sErr = validateAmount(data.saved, { allowZero: true }); if (sErr) errors.saved = sErr; }
  if (data.targetDate && !isValidDateStr(data.targetDate)) errors.targetDate = "Choose a valid date";
  else if (data.targetDate && !editingId && data.targetDate < todayStr()) errors.targetDate = "Target date should be in the future";
  showFormErrors(form, errors);
  if (Object.keys(errors).length) return;

  const btn = form.querySelector("button[type=submit]");
  setLoading(btn, true, "Saving…");
  try {
    await saveGoal({ ...data, target: parseAmount(data.target), saved: parseAmount(data.saved) }, editingId);
    toast(editingId ? "Goal updated" : "Goal created", "success");
    closeModal("goal-modal");
  } catch (err) { toast(friendlyError(err), "error"); }
  finally { setLoading(btn, false); }
}

async function onAction(e) {
  const btn = e.target.closest("[data-goal-action]");
  if (!btn) return;
  if (btn.dataset.goalAction === "first") return openGoalForm();
  const goal = getState().goals.find(g => g.id === btn.dataset.id);
  if (!goal) return;
  const action = btn.dataset.goalAction;
  if (action === "edit") return openGoalForm(goal);
  if (action === "delete") {
    const ok = await confirmDialog({ title: "Delete goal?", message: `"${goal.name}" and its progress will be deleted.`, confirmText: "Delete", danger: true });
    if (!ok) return;
    try { await deleteGoal(goal.id); toast("Goal deleted", "success"); } catch (err) { toast(friendlyError(err), "error"); }
    return;
  }
  const withdraw = action === "withdraw";
  const value = await promptDialog({
    title: withdraw ? `Withdraw from ${goal.name}` : `Add to ${goal.name}`,
    message: withdraw ? `Currently saved: ${formatMoney(goal.saved)}` : `${formatMoney(Math.max(0, goal.target - goal.saved))} left to reach your target.`,
    label: "Amount", type: "number", placeholder: "0.00", confirmText: withdraw ? "Withdraw" : "Add savings",
    validate: v => validateAmount(v) || (withdraw && parseAmount(v) > goal.saved ? "You can't withdraw more than you've saved" : null)
  });
  if (value === null) return;
  const amount = parseAmount(value);
  try {
    await adjustGoal(goal.id, withdraw ? -amount : amount);
    const newSaved = round2(goal.saved + (withdraw ? -amount : amount));
    if (!withdraw && newSaved >= goal.target && goal.saved < goal.target) toast(`🎉 You reached your ${goal.name} goal!`, "success", { timeout: 7000 });
    else toast(withdraw ? `${formatMoney(amount)} withdrawn` : `${formatMoney(amount)} added to ${goal.name}`, "success");
  } catch (err) { toast(friendlyError(err), "error"); }
}

export function render() {
  const { goals, loaded } = getState();
  const list = $("#goals-list");
  if (!loaded.goals) { list.innerHTML = loadingBlock(); return; }
  const totalSaved = goals.reduce((a, g) => a + (g.saved || 0), 0);
  const totalTarget = goals.reduce((a, g) => a + (g.target || 0), 0);
  $("#goals-summary").textContent = goals.length
    ? `${formatMoney(totalSaved)} saved of ${formatMoney(totalTarget)} across ${goals.length} goal${goals.length > 1 ? "s" : ""}`
    : "Save towards the things that matter.";
  if (!goals.length) {
    list.innerHTML = `<div class="card">${emptyState("target", "No savings goals yet", "Create a goal like “Laptop – ₹50,000” and track your progress.", `<button class="btn btn-primary btn-sm" data-goal-action="first">Create a goal</button>`)}</div>`;
    return;
  }
  const today = todayStr();
  list.innerHTML = goals.map(g => {
    const pct = percent(g.saved, g.target);
    const done = g.saved >= g.target;
    const left = Math.max(0, g.target - g.saved);
    let timing = "No target date";
    if (g.targetDate) {
      const days = daysBetween(today, g.targetDate);
      if (done) timing = `Target date ${formatDate(g.targetDate)}`;
      else if (days < 0) timing = `<span class="expense-text">Overdue since ${formatDate(g.targetDate)}</span>`;
      else {
        const months = Math.max(1, days / 30.44);
        timing = `${days} day(s) left · save ~${formatMoney(left / months, { decimals: 0 })}/month`;
      }
    }
    return `<div class="card goal-card ${done ? "done" : ""}">
      <div class="goal-head">
        <span class="goal-icon">${escapeHtml(g.icon || "🎯")}</span>
        <div class="grow"><h3>${escapeHtml(g.name)}</h3><small class="muted">${timing}</small></div>
        ${done ? `<span class="pill pill-success">Completed</span>` : ""}
      </div>
      <div class="goal-amounts"><strong>${formatMoney(g.saved)}</strong><span class="muted">of ${formatMoney(g.target)}</span><span class="goal-pct">${Math.round(pct)}%</span></div>
      ${progressBar(pct, done ? "done" : "ok")}
      <div class="goal-actions">
        <button class="btn btn-primary btn-sm" data-goal-action="add" data-id="${g.id}">Add money</button>
        <button class="btn btn-ghost btn-sm" data-goal-action="withdraw" data-id="${g.id}" ${g.saved > 0 ? "" : "disabled"}>Withdraw</button>
        <span class="grow"></span>
        <button class="icon-btn" data-goal-action="edit" data-id="${g.id}" aria-label="Edit goal" title="Edit">${icon("edit")}</button>
        <button class="icon-btn danger" data-goal-action="delete" data-id="${g.id}" aria-label="Delete goal" title="Delete">${icon("trash")}</button>
      </div>
    </div>`;
  }).join("");
}
