/**
 * Pure date logic for recurring transactions (no Firebase here).
 * A rule: { startDate, endDate?, frequency: 'daily'|'weekly'|'monthly', lastGenerated? }
 */
import { parseDate, toDateStr, addDays, addMonths } from "./utils.js";
import { LIMITS } from "./constants.js";

function nth(rule, n) {
  const start = parseDate(rule.startDate);
  if (rule.frequency === "daily") return addDays(start, n);
  if (rule.frequency === "weekly") return addDays(start, 7 * n);
  return addMonths(start, n, start.getDate()); // monthly, clamps 31st → month end
}

/** All occurrence dates strictly after `after` (or from start) and up to `until`, inclusive. */
export function occurrencesBetween(rule, after, until, cap = LIMITS.maxRecurringBackfill) {
  const out = [];
  const end = rule.endDate && rule.endDate < until ? rule.endDate : until;
  for (let n = 0; n < 100000 && out.length < cap; n++) {
    const d = toDateStr(nth(rule, n));
    if (d > end) break;
    if (!after || d > after) out.push(d);
  }
  return out;
}

/** Next occurrence on/after `fromDate` that hasn't been generated yet, or null. */
export function nextOccurrence(rule, fromDate) {
  for (let n = 0; n < 100000; n++) {
    const d = toDateStr(nth(rule, n));
    if (rule.endDate && d > rule.endDate) return null;
    if (d >= fromDate && (!rule.lastGenerated || d > rule.lastGenerated)) return d;
  }
  return null;
}

export const recurringTxId = (ruleId, date) => `rec_${ruleId}_${date}`;
