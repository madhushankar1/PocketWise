/** Add / edit transaction modal, plus receipt viewer and delete flow (shared by all views). */
import { $, escapeHtml, todayStr, validateTransaction, showFormErrors, getCurrency, formatMoney } from "../utils.js";
import { PAYMENT_METHODS } from "../constants.js";
import { getState, allCategories, categoryExists } from "../state.js";
import { addTransaction, updateTransaction, deleteTransaction, removeReceipt } from "../db.js";
import { validateReceipt, receiptsEnabled } from "../storage.js";
import { openModal, closeModal, toast, setLoading, confirmDialog, withButton } from "../ui.js";
import { friendlyError } from "../utils.js";

let editing = null;   // transaction being edited, or null
let viewing = null;   // transaction whose receipt is open

export function fillCategorySelect(select, type, selected) {
  const cats = allCategories(type);
  select.innerHTML = cats.map(c => `<option value="${escapeHtml(c.id)}">${c.icon} ${escapeHtml(c.name)}</option>`).join("");
  if (selected && cats.some(c => c.id === selected)) select.value = selected;
}

export function fillPaymentSelect(select, selected = "upi") {
  select.innerHTML = PAYMENT_METHODS.map(p => `<option value="${p.id}">${p.label}</option>`).join("");
  select.value = selected;
}

export function initTransactionForm() {
  const form = $("#tx-form");
  fillPaymentSelect(form.elements.paymentMethod);
  form.addEventListener("change", e => {
    if (e.target.name === "type") fillCategorySelect(form.elements.category, e.target.value);
  });
  form.addEventListener("submit", onSubmit);
  $("#receipt-delete").addEventListener("click", onDeleteReceipt);
  if (!receiptsEnabled()) $("#tx-receipt-field").hidden = true;
}

/** Open the modal. `tx` = existing transaction to edit; `defaults` prefill a new one. */
export function openTransactionForm(tx = null, defaults = {}) {
  editing = tx;
  const form = $("#tx-form");
  form.reset();
  showFormErrors(form, {});
  const data = tx || { type: "expense", date: todayStr(), paymentMethod: "upi", ...defaults };
  form.elements.type.value = data.type;
  fillCategorySelect(form.elements.category, data.type, data.category);
  form.elements.title.value = data.title || "";
  form.elements.amount.value = data.amount ?? "";
  form.elements.date.value = data.date || todayStr();
  form.elements.paymentMethod.value = data.paymentMethod || "upi";
  form.elements.description.value = data.description || "";
  $("#tx-currency-symbol").textContent = currencySymbol();
  $("#tx-modal-title").textContent = tx ? "Edit transaction" : "Add transaction";
  $("#tx-submit").textContent = tx ? "Save changes" : "Add transaction";
  const cur = $("#tx-receipt-current");
  cur.hidden = !tx?.receiptUrl;
  cur.innerHTML = tx?.receiptUrl
    ? `<img src="${escapeHtml(tx.receiptUrl)}" alt="Current receipt" /><span>Receipt attached. Choose a new image to replace it.</span>`
    : "";
  openModal("tx-modal");
}

function currencySymbol() {
  const parts = new Intl.NumberFormat(getCurrency().locale, { style: "currency", currency: getCurrency().code }).formatToParts(0);
  return parts.find(p => p.type === "currency")?.value || getCurrency().code;
}

async function onSubmit(e) {
  e.preventDefault();
  const form = e.currentTarget;
  const data = {
    title: form.elements.title.value,
    amount: form.elements.amount.value,
    type: form.elements.type.value,
    category: form.elements.category.value,
    date: form.elements.date.value,
    paymentMethod: form.elements.paymentMethod.value,
    description: form.elements.description.value
  };
  const { valid, errors } = validateTransaction(data, categoryExists);
  const file = form.elements.receipt.files[0];
  const receiptErr = validateReceipt(file);
  if (receiptErr) errors.receipt = receiptErr;
  showFormErrors(form, errors);
  if (!valid || receiptErr) return;

  const btn = $("#tx-submit");
  setLoading(btn, true, file ? "Uploading…" : "Saving…");
  try {
    if (editing) {
      await updateTransaction(editing.id, data, file);
      toast("Transaction updated", "success");
    } else {
      await addTransaction(data, file);
      toast(`${data.type === "income" ? "Income" : "Expense"} of ${formatMoney(Number(data.amount))} added`, "success");
    }
    closeModal("tx-modal");
  } catch (err) {
    console.error(err);
    toast(friendlyError(err), "error", { timeout: 7000 });
  } finally {
    setLoading(btn, false);
  }
}

/** Delete with confirmation. */
export async function confirmDeleteTransaction(id) {
  const tx = getState().transactions.find(t => t.id === id);
  if (!tx) return;
  const ok = await confirmDialog({
    title: "Delete transaction?",
    message: `"${tx.title}" (${formatMoney(tx.amount)}) will be permanently deleted${tx.receiptPath ? ", along with its receipt" : ""}.`,
    confirmText: "Delete", danger: true
  });
  if (!ok) return;
  try {
    await deleteTransaction(tx);
    toast("Transaction deleted", "success");
  } catch (err) {
    toast(friendlyError(err), "error");
  }
}

export function openReceipt(id) {
  const tx = getState().transactions.find(t => t.id === id);
  if (!tx?.receiptUrl) return;
  viewing = tx;
  $("#receipt-title").textContent = `Receipt · ${tx.title}`;
  $("#receipt-img").src = tx.receiptUrl;
  $("#receipt-open").href = tx.receiptUrl;
  openModal("receipt-modal");
}

async function onDeleteReceipt(e) {
  if (!viewing) return;
  const tx = viewing;
  const ok = await confirmDialog({ title: "Delete receipt?", message: "The image will be removed. The transaction itself is kept.", confirmText: "Delete", danger: true });
  if (!ok) return;
  const done = await withButton(e.currentTarget, () => removeReceipt(tx).then(() => true), { success: "Receipt deleted" });
  if (done) closeModal("receipt-modal");
}

/** Event delegation helper for any list containing tx rows. */
export function handleTxAction(e) {
  const btn = e.target.closest("[data-action]");
  if (!btn) return;
  const id = btn.dataset.id;
  if (btn.dataset.action === "edit") {
    const tx = getState().transactions.find(t => t.id === id);
    if (tx) openTransactionForm(tx);
  } else if (btn.dataset.action === "delete") confirmDeleteTransaction(id);
  else if (btn.dataset.action === "receipt") openReceipt(id);
}
