/** Recurring transaction rules: CRUD, pause/resume, upcoming reminders. */
import { $, escapeHtml, formatMoney, todayStr, toDateStr, addDays, relativeDay, formatDate, isValidDateStr, validateAmount, showFormErrors, paymentLabel } from "../utils.js";
import { RECURRENCE } from "../constants.js";
import { getState, getCategory, categoryExists } from "../state.js";
import { saveRecurring, setRecurringActive, deleteRecurring, processRecurring } from "../db.js";
import { nextOccurrence, occurrencesBetween } from "../recurring-engine.js";
import { openModal, closeModal, toast, setLoading, confirmDialog, emptyState, loadingBlock } from "../ui.js";
import { categoryIcon } from "../components.js";
import { icon } from "../icons.js";
import { fillCategorySelect, fillPaymentSelect } from "./transaction-form.js";
import { friendlyError } from "../utils.js";

let editingId = null;

export function init() {
  const form = $("#rec-form");
  form.elements.frequency.innerHTML = RECURRENCE.map(r => `<option value="${r.id}">${r.label}</option>`).join("");
  fillPaymentSelect(form.elements.paymentMethod, "bank_transfer");
  form.addEventListener("change", e => { if (e.target.name === "type") fillCategorySelect(form.elements.category, e.target.value); });
  form.addEventListener("submit", onSubmit);
  $("#rec-add").addEventListener("click", () => openForm());
  $("#rec-list").addEventListener("click", onAction);
}

function openForm(rule = null) {
  editingId = rule?.id || null;
  const form = $("#rec-form");
  form.reset();
  showFormErrors(form, {});
  const r = rule || { type: "expense", frequency: "monthly", paymentMethod: "bank_transfer", startDate: todayStr(), category: "rent" };
  form.elements.type.value = r.type;
  fillCategorySelect(form.elements.category, r.type, r.category);
  form.elements.title.value = r.title || "";
  form.elements.amount.value = r.amount ?? "";
  form.elements.frequency.value = r.frequency;
  form.elements.paymentMethod.value = r.paymentMethod;
  form.elements.startDate.value = r.startDate;
  form.elements.endDate.value = r.endDate || "";
  form.elements.description.value = r.description || "";
  form.elements.startDate.disabled = !!rule?.lastGenerated; // changing start after generation could create odd duplicates
  $("#rec-modal-title").textContent = rule ? "Edit recurring transaction" : "New recurring transaction";
  openModal("recurring-modal");
}

async function onSubmit(e) {
  e.preventDefault();
  const form = e.currentTarget;
  const existing = getState().recurring.find(r => r.id === editingId);
  const data = {
    title: form.elements.title.value, amount: form.elements.amount.value, type: form.elements.type.value,
    category: form.elements.category.value, paymentMethod: form.elements.paymentMethod.value,
    frequency: form.elements.frequency.value,
    startDate: form.elements.startDate.disabled ? existing.startDate : form.elements.startDate.value,
    endDate: form.elements.endDate.value, description: form.elements.description.value,
    active: existing ? existing.active : true
  };
  const errors = {};
  if (!data.title.trim()) errors.title = "Title is required";
  const aErr = validateAmount(data.amount); if (aErr) errors.amount = aErr;
  if (!categoryExists(data.category)) errors.category = "Choose a category";
  if (!isValidDateStr(data.startDate)) errors.startDate = "Choose a start date";
  if (data.endDate && (!isValidDateStr(data.endDate) || data.endDate < data.startDate)) errors.endDate = "End date must be after the start date";
  showFormErrors(form, errors);
  if (Object.keys(errors).length) return;

  // Warn before back-filling a lot of past entries.
  if (!existing) {
    const backfill = occurrencesBetween(data, "", todayStr()).length;
    if (backfill > 1) {
      const ok = await confirmDialog({
        title: "Add past entries?",
        message: `The start date is in the past, so ${backfill} transactions (one per ${data.frequency.replace("ly", "").replace("dai", "day")}) up to today will be created.`,
        confirmText: "Continue"
      });
      if (!ok) return;
    }
  }

  const btn = form.querySelector("button[type=submit]");
  setLoading(btn, true, "Saving…");
  try {
    await saveRecurring(data, editingId);
    closeModal("recurring-modal");
    toast(editingId ? "Recurring transaction updated" : "Recurring transaction created", "success");
    const n = await processRecurring();
    if (n) toast(`${n} transaction${n > 1 ? "s" : ""} added from recurring rules`, "info");
  } catch (err) { toast(friendlyError(err), "error"); }
  finally { setLoading(btn, false); }
}

async function onAction(e) {
  const btn = e.target.closest("[data-rec-action]");
  if (!btn) return;
  if (btn.dataset.recAction === "first") return openForm();
  const rule = getState().recurring.find(r => r.id === btn.dataset.id);
  if (!rule) return;
  const action = btn.dataset.recAction;
  try {
    if (action === "edit") openForm(rule);
    else if (action === "toggle") {
      const yesterday = toDateStr(addDays(new Date(), -1));
      const skip = !rule.active && (rule.lastGenerated || "") < yesterday ? yesterday : undefined;
      await setRecurringActive(rule.id, !rule.active, skip);
      toast(rule.active ? `${rule.title} paused` : `${rule.title} resumed`, "success");
      if (!rule.active) {
        const n = await processRecurring();
        if (n) toast(`${n} transaction${n > 1 ? "s" : ""} added`, "info");
      }
    } else if (action === "delete") {
      const ok = await confirmDialog({ title: "Delete recurring rule?", message: `"${rule.title}" will stop repeating. Transactions already created are kept.`, confirmText: "Delete", danger: true });
      if (!ok) return;
      await deleteRecurring(rule.id);
      toast("Recurring rule deleted", "success");
    }
  } catch (err) { toast(friendlyError(err), "error"); }
}

export function render() {
  const { recurring, loaded } = getState();
  const list = $("#rec-list");
  if (!loaded.recurring) { list.innerHTML = loadingBlock(); return; }
  const today = todayStr();
  const horizon = toDateStr(addDays(new Date(), 7));

  const upcoming = recurring.filter(r => r.active)
    .map(r => ({ r, next: nextOccurrence(r, today) }))
    .filter(x => x.next && x.next <= horizon)
    .sort((a, b) => a.next.localeCompare(b.next));
  $("#rec-upcoming").innerHTML = upcoming.length
    ? upcoming.map(({ r, next }) => `<div class="mini-row">${categoryIcon(r.category, "sm")}<span class="grow">${escapeHtml(r.title)}</span><span class="pill ${next === today ? "pill-warn" : "pill-muted"}">${relativeDay(next)}</span><strong class="${r.type}-text">${formatMoney(r.amount)}</strong></div>`).join("")
    : `<p class="muted">Nothing due in the next 7 days.</p>`;

  if (!recurring.length) {
    list.innerHTML = emptyState("repeat", "No recurring transactions", "Add rent, internet, gym or subscriptions once and they'll be logged automatically.", `<button class="btn btn-primary btn-sm" data-rec-action="first">Add recurring</button>`);
    return;
  }
  list.innerHTML = recurring.map(r => {
    const next = r.active ? nextOccurrence(r, today) : null;
    const freq = RECURRENCE.find(f => f.id === r.frequency)?.label || r.frequency;
    return `<div class="rec-row ${r.active ? "" : "paused"}">
      ${categoryIcon(r.category)}
      <div class="grow">
        <strong>${escapeHtml(r.title)}</strong>
        <small class="muted">${freq} · ${escapeHtml(getCategory(r.category).name)} · ${paymentLabel(r.paymentMethod)} · since ${formatDate(r.startDate)}${r.endDate ? ` until ${formatDate(r.endDate)}` : ""}</small>
        <small>${r.active ? (next ? `Next: <strong>${relativeDay(next)}</strong>` : "Finished") : "Paused"}</small>
      </div>
      <strong class="${r.type}-text">${formatMoney(r.amount)}</strong>
      <div class="tx-actions">
        <button class="btn btn-ghost btn-sm" data-rec-action="toggle" data-id="${r.id}">${r.active ? "Pause" : "Resume"}</button>
        <button class="icon-btn" data-rec-action="edit" data-id="${r.id}" aria-label="Edit">${icon("edit")}</button>
        <button class="icon-btn danger" data-rec-action="delete" data-id="${r.id}" aria-label="Delete">${icon("trash")}</button>
      </div>
    </div>`;
  }).join("");
}
