/**
 * Smart spending insights.
 *
 * Architecture: an insight "provider" is any async function (context) => Insight[].
 * Today only the rule-based provider below is registered. To add AI later, register
 * a provider that sends an aggregated, anonymised summary (buildSummary) to your own
 * backend / Cloud Function that calls an LLM — never put API keys in frontend code.
 *
 * Insight shape: { id, kind: 'positive'|'negative'|'neutral'|'tip', title, message, priority }
 */
import { filterRange, totals, byCategory, budgetStatus, noSpendStats } from "./calc.js";
import { getPeriodRange, formatMoney, percent, daysInMonth, parseDate, sumBy } from "./utils.js";
import { getCategory } from "./state.js";

const providers = [ruleBasedInsights];

export function registerInsightProvider(fn) { providers.push(fn); }

export async function getInsights(state, limit = 8) {
  const results = await Promise.all(providers.map(p => Promise.resolve(p(state)).catch(() => [])));
  return results.flat().sort((a, b) => b.priority - a.priority).slice(0, limit);
}

/** Compact, privacy-friendly summary to send to an AI provider in the future. */
export function buildSummary(state, ref = new Date()) {
  const cur = getPeriodRange("month", ref);
  const prev = getPeriodRange("month", new Date(ref.getFullYear(), ref.getMonth() - 1, 1));
  const curTx = filterRange(state.transactions, cur.start, cur.end);
  const prevTx = filterRange(state.transactions, prev.start, prev.end);
  return {
    currency: state.profile?.currency || "INR",
    currentMonth: { ...totals(curTx), categories: byCategory(curTx).map(c => ({ name: getCategory(c.id).name, total: c.total })) },
    previousMonth: { ...totals(prevTx), categories: byCategory(prevTx).map(c => ({ name: getCategory(c.id).name, total: c.total })) },
    monthlyBudget: Number(state.profile?.monthlyBudget) || 0
  };
}

function ruleBasedInsights(state, ref = new Date()) {
  const out = [];
  const add = (id, kind, title, message, priority) => out.push({ id, kind, title, message, priority });
  const txs = state.transactions;
  if (!txs.length) {
    add("start", "tip", "Start tracking", "Add your first income and expenses to unlock personalised insights.", 10);
    return out;
  }

  const cur = getPeriodRange("month", ref);
  const prevRef = new Date(ref.getFullYear(), ref.getMonth() - 1, 1);
  const prev = getPeriodRange("month", prevRef);
  const curTx = filterRange(txs, cur.start, cur.end);
  const prevTx = filterRange(txs, prev.start, prev.end);
  const curT = totals(curTx), prevT = totals(prevTx);
  const curCats = byCategory(curTx), prevCats = byCategory(prevTx);
  const prevMap = Object.fromEntries(prevCats.map(c => [c.id, c.total]));

  // Pro-rate last month to the same day so mid-month comparisons are fair.
  const day = ref.getDate();
  const prevDays = daysInMonth(prevRef.getFullYear(), prevRef.getMonth());
  const prevSameDayEnd = `${prev.start.slice(0, 8)}${String(Math.min(day, prevDays)).padStart(2, "0")}`;
  const prevToDate = totals(filterRange(txs, prev.start, prevSameDayEnd));

  // 1. Highest spending category
  if (curCats.length) {
    const top = curCats[0], cat = getCategory(top.id);
    add("top-cat", "neutral", `${cat.icon} ${cat.name} is your top expense`,
      `${formatMoney(top.total)} this month — ${Math.round(top.share)}% of your spending.`, 70);
  }

  // 2. Overall change vs last month (to date)
  if (prevToDate.expense > 0 && curT.expense > 0) {
    const change = percent(curT.expense - prevToDate.expense, prevToDate.expense);
    if (Math.abs(change) >= 10) {
      const up = change > 0;
      add("mom", up ? "negative" : "positive",
        up ? `Spending is up ${Math.round(change)}%` : `Spending is down ${Math.round(-change)}%`,
        `${formatMoney(curT.expense)} so far this month vs ${formatMoney(prevToDate.expense)} by the same day last month.`, up ? 85 : 60);
    }
  }

  // 3. Category changes vs full previous month
  curCats.slice(0, 5).forEach(c => {
    const before = prevMap[c.id];
    if (!before || before < 1) return;
    const change = percent(c.total - before, before);
    const cat = getCategory(c.id);
    if (change >= 20) {
      add(`cat-up-${c.id}`, "negative", `${Math.round(change)}% more on ${cat.name.toLowerCase()}`,
        `You've spent ${formatMoney(c.total)} on ${cat.name.toLowerCase()} this month, already above last month's ${formatMoney(before)}.`, 75);
    }
  });
  prevCats.slice(0, 5).forEach(c => {
    const now = curCats.find(x => x.id === c.id)?.total || 0;
    if (day >= 20 && c.total > 0 && now < c.total * 0.6) {
      const cat = getCategory(c.id);
      add(`cat-down-${c.id}`, "positive", `Less spent on ${cat.name.toLowerCase()}`,
        `${formatMoney(now)} this month vs ${formatMoney(c.total)} last month. Nice work!`, 40);
    }
  });

  // 4. Budget pace
  const b = budgetStatus(state, ref).overall;
  if (b.budget > 0 && curT.expense > 0) {
    const projected = (curT.expense / day) * daysInMonth(ref.getFullYear(), ref.getMonth());
    if (b.level === "over") {
      add("budget-over", "negative", "Monthly budget exceeded",
        `You're ${formatMoney(-b.remaining)} over your ${formatMoney(b.budget)} budget.`, 100);
    } else if (projected > b.budget * 1.05) {
      add("budget-pace", "negative", "On track to overspend",
        `At this pace you'll spend about ${formatMoney(projected)} — ${formatMoney(projected - b.budget)} over budget. Try to keep daily spending under ${formatMoney(b.dailyAllowance)}.`, 90);
    } else {
      add("budget-ok", "positive", "Spending is within budget",
        `Projected month spend: ${formatMoney(projected)} of ${formatMoney(b.budget)}.`, 30);
    }
  } else if (!b.budget) {
    add("no-budget", "tip", "Set a monthly budget", "A budget helps you get warnings before you overspend.", 20);
  }

  // 5. Savings rate
  if (curT.income > 0) {
    const rate = percent(curT.net, curT.income);
    if (rate >= 20) add("savings-good", "positive", `You're saving ${Math.round(rate)}% of income`, `${formatMoney(curT.net)} saved this month. Keep it up!`, 50);
    else if (rate < 0) add("savings-neg", "negative", "Spending more than you earn", `Expenses exceed income by ${formatMoney(-curT.net)} this month.`, 95);
    else add("savings-low", "tip", `Savings rate is ${Math.round(rate)}%`, "Many people aim to save at least 20% of their income.", 45);
  }

  // 6. Small frequent purchases
  const small = curTx.filter(t => t.type === "expense" && t.amount <= 250);
  if (small.length >= 8) {
    add("small", "tip", "Small purchases add up",
      `${small.length} purchases under ${formatMoney(250)} this month total ${formatMoney(sumBy(small, t => t.amount))}. Cutting unnecessary ones is an easy win.`, 55);
  }

  // 7. Weekend vs weekday
  const exp = curTx.filter(t => t.type === "expense");
  const weekend = sumBy(exp.filter(t => [0, 6].includes(parseDate(t.date).getDay())), t => t.amount);
  if (exp.length >= 6 && weekend > curT.expense * 0.5) {
    add("weekend", "neutral", "Weekends are expensive", `${Math.round(percent(weekend, curT.expense))}% of this month's spending happened on weekends.`, 35);
  }

  // 8. No-spend days
  const ns = noSpendStats(txs, cur.start, cur.end, state.profile?.startDate);
  if (ns.count >= 3) add("nospend", "positive", `${ns.count} no-spend days this month`, ns.streak >= 2 ? `Current streak: ${ns.streak} days.` : "Every no-spend day helps your savings.", 25);

  // 9. Generic reduction tip if expenses grew
  if (prevT.expense > 0 && curT.expense > prevT.expense) {
    add("reduce", "tip", "Room to cut back", `Your expenses already exceed last month's total. Review ${curCats[0] ? getCategory(curCats[0].id).name.toLowerCase() : "discretionary"} spending and skip unnecessary purchases.`, 65);
  }
  return out;
}
