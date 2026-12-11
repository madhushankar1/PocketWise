/** Categories: built-in list + create / edit / delete custom categories. */
import { $, escapeHtml, showFormErrors, formatMoney } from "../utils.js";
import { CATEGORY_ICON_CHOICES, CATEGORY_COLORS, FALLBACK_CATEGORY, LIMITS } from "../constants.js";
import { getState, allCategories, getCategory } from "../state.js";
import { saveCategory, deleteCategory } from "../db.js";
import { openModal, closeModal, toast, setLoading, confirmDialog } from "../ui.js";
import { icon } from "../icons.js";
import { friendlyError } from "../utils.js";

let editingId = null;

export function init() {
  $("#cat-add").addEventListener("click", () => openForm());
  $("#cat-icons").innerHTML = CATEGORY_ICON_CHOICES.map(i => `<button type="button" data-icon-value="${i}">${i}</button>`).join("");
  $("#cat-colors").innerHTML = CATEGORY_COLORS.map(c => `<button type="button" data-color="${c}" style="--c:${c}" aria-label="Colour ${c}"></button>`).join("");
  $("#cat-icons").addEventListener("click", e => { const b = e.target.closest("button"); if (b) pick("icon", b.dataset.iconValue); });
  $("#cat-colors").addEventListener("click", e => { const b = e.target.closest("button"); if (b) pick("color", b.dataset.color); });
  $("#cat-form").addEventListener("submit", onSubmit);
  ["#cat-expense", "#cat-income"].forEach(s => $(s).addEventListener("click", onAction));
}

function pick(field, value) {
  $("#cat-form").elements[field].value = value;
  const box = field === "icon" ? "#cat-icons" : "#cat-colors";
  const attr = field === "icon" ? "iconValue" : "color";
  document.querySelectorAll(`${box} button`).forEach(b => b.classList.toggle("active", b.dataset[attr] === value));
}

function openForm(cat = null, type = "expense") {
  editingId = cat?.id || null;
  const form = $("#cat-form");
  form.reset();
  showFormErrors(form, {});
  form.elements.type.value = cat?.type || type;
  [...form.elements.type].forEach(r => { r.disabled = !!cat; }); // type can't change once used
  form.elements.name.value = cat?.name || "";
  pick("icon", cat?.icon || CATEGORY_ICON_CHOICES[0]);
  pick("color", cat?.color || CATEGORY_COLORS[0]);
  $("#cat-modal-title").textContent = cat ? "Edit category" : "New category";
  openModal("category-modal");
}

async function onSubmit(e) {
  e.preventDefault();
  const form = e.currentTarget;
  const data = { name: form.elements.name.value.trim(), icon: form.elements.icon.value, color: form.elements.color.value, type: form.elements.type.value };
  const errors = {};
  if (!data.name) errors.name = "Name is required";
  else if (data.name.length > LIMITS.categoryNameMax) errors.name = `Max ${LIMITS.categoryNameMax} characters`;
  else if (allCategories(data.type).some(c => c.id !== editingId && c.name.toLowerCase() === data.name.toLowerCase())) errors.name = "A category with this name already exists";
  showFormErrors(form, errors);
  if (Object.keys(errors).length) return;
  const btn = form.querySelector("button[type=submit]");
  setLoading(btn, true, "Saving…");
  try {
    await saveCategory(data, editingId);
    toast(editingId ? "Category updated" : "Category created", "success");
    closeModal("category-modal");
  } catch (err) { toast(friendlyError(err), "error"); }
  finally { setLoading(btn, false); }
}

async function onAction(e) {
  const btn = e.target.closest("[data-cat-action]");
  if (!btn) return;
  const cat = getState().customCategories.find(c => c.id === btn.dataset.id);
  if (!cat) return;
  if (btn.dataset.catAction === "edit") return openForm(cat);
  const used = getState().transactions.filter(t => t.category === cat.id).length;
  const fallback = getCategory(FALLBACK_CATEGORY[cat.type]);
  const ok = await confirmDialog({
    title: `Delete “${cat.name}”?`,
    message: used ? `${used} transaction(s) use this category and will be moved to “${fallback.name}”.` : "This category isn't used by any transactions.",
    confirmText: "Delete", danger: true
  });
  if (!ok) return;
  try {
    await deleteCategory(cat, fallback.id);
    toast("Category deleted", "success");
  } catch (err) { toast(friendlyError(err), "error"); }
}

export function render() {
  const { transactions } = getState();
  const usage = {};
  transactions.forEach(t => {
    const u = usage[t.category] || (usage[t.category] = { n: 0, total: 0 });
    u.n++; u.total += t.amount;
  });
  ["expense", "income"].forEach(type => {
    $(`#cat-${type}`).innerHTML = allCategories(type).map(c => {
      const u = usage[c.id];
      return `<div class="cat-row">
        <span class="cat-icon" style="--c:${c.color}">${c.icon}</span>
        <div class="grow"><strong>${escapeHtml(c.name)}</strong><small class="muted">${u ? `${u.n} transaction(s) · ${formatMoney(u.total)}` : "Not used yet"}</small></div>
        ${c.custom ? `<button class="icon-btn" data-cat-action="edit" data-id="${c.id}" aria-label="Edit ${escapeHtml(c.name)}">${icon("edit")}</button>
          <button class="icon-btn danger" data-cat-action="delete" data-id="${c.id}" aria-label="Delete ${escapeHtml(c.name)}">${icon("trash")}</button>`
        : `<span class="pill pill-muted">Built-in</span>`}
      </div>`;
    }).join("");
  });
}
