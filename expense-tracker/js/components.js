/** Shared HTML snippets used by several views. */
import { escapeHtml, formatMoney, relativeDay, paymentLabel } from "./utils.js";
import { getCategory } from "./state.js";
import { icon } from "./icons.js";

export function categoryIcon(id, size = "") {
  const c = getCategory(id);
  return `<span class="cat-icon ${size}" style="--c:${c.color}" title="${escapeHtml(c.name)}">${c.icon}</span>`;
}

export function amountHtml(tx) {
  const sign = tx.type === "income" ? "+" : "−";
  return `<span class="amount ${tx.type}">${sign}${formatMoney(tx.amount, { decimals: 2 })}</span>`;
}

/** One transaction row. Actions use data-action + data-id (event delegation in views). */
export function txRowHtml(tx, { actions = true } = {}) {
  const c = getCategory(tx.category);
  const meta = [c.name, paymentLabel(tx.paymentMethod)];
  return `<div class="tx-row" data-id="${tx.id}">
    ${categoryIcon(tx.category)}
    <div class="tx-main">
      <div class="tx-title">${escapeHtml(tx.title)}
        ${tx.recurringId ? `<span class="pill pill-muted" title="Created by a recurring rule">${icon("repeat")}Auto</span>` : ""}
      </div>
      <div class="tx-meta">${meta.map(escapeHtml).join(" · ")}${tx.description ? ` · <span class="tx-desc">${escapeHtml(tx.description)}</span>` : ""}</div>
    </div>
    <div class="tx-date">${relativeDay(tx.date)}</div>
    ${amountHtml(tx)}
    ${actions ? `<div class="tx-actions">
      ${tx.receiptUrl ? `<button class="icon-btn" data-action="receipt" data-id="${tx.id}" title="View receipt" aria-label="View receipt">${icon("clip")}</button>` : ""}
      <button class="icon-btn" data-action="edit" data-id="${tx.id}" title="Edit" aria-label="Edit ${escapeHtml(tx.title)}">${icon("edit")}</button>
      <button class="icon-btn danger" data-action="delete" data-id="${tx.id}" title="Delete" aria-label="Delete ${escapeHtml(tx.title)}">${icon("trash")}</button>
    </div>` : ""}
  </div>`;
}

const INSIGHT_ICONS = { positive: "check", negative: "alert", neutral: "pie", tip: "bulb" };
export function insightItemHtml(i) {
  return `<div class="insight insight-${i.kind}">
    <span class="insight-icon">${icon(INSIGHT_ICONS[i.kind] || "info")}</span>
    <div><strong>${escapeHtml(i.title)}</strong><p>${escapeHtml(i.message)}</p></div>
  </div>`;
}
