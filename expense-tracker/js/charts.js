/** Chart.js helpers: theme-aware defaults and create-or-update by canvas id. */
import { formatMoney } from "./utils.js";

const charts = new Map();

function css(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

export const chartColors = () => ({
  income: css("--income"), expense: css("--expense"), primary: css("--primary"),
  muted: css("--muted"), grid: css("--border"), text: css("--text-2"), surface: css("--surface")
});

function applyDefaults() {
  const C = window.Chart;
  const c = chartColors();
  C.defaults.font.family = getComputedStyle(document.body).fontFamily;
  C.defaults.color = c.text;
  C.defaults.borderColor = c.grid;
  C.defaults.plugins.legend.labels.usePointStyle = true;
  C.defaults.plugins.legend.labels.boxWidth = 8;
  C.defaults.plugins.tooltip.callbacks.label = ctx => {
    const v = ctx.parsed?.y ?? ctx.parsed;
    const label = ctx.dataset.label || ctx.label || "";
    return `${label}: ${formatMoney(typeof v === "number" ? v : 0, { decimals: 2 })}`;
  };
}

/** Creates the chart the first time, then updates data/options in place. */
export function renderChart(canvasId, config) {
  if (!window.Chart) return null;
  const canvas = document.getElementById(canvasId);
  if (!canvas) return null;
  applyDefaults();
  let chart = charts.get(canvasId);
  if (chart && chart.config.type !== config.type) { chart.destroy(); chart = null; }
  if (!chart) {
    chart = new window.Chart(canvas, config);
    charts.set(canvasId, chart);
  } else {
    chart.data = config.data;
    chart.options = config.options || {};
    chart.update();
  }
  return chart;
}

/** Re-create all charts (used after theme switch so colours refresh). */
export function destroyAllCharts() {
  charts.forEach(c => c.destroy());
  charts.clear();
}

export const moneyTicks = { callback: v => formatMoney(v, { compact: true }) };
