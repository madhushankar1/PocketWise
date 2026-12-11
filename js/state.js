/**
 * Tiny reactive store. Firestore listeners write into it; views subscribe and re-render.
 */
import { DEFAULT_CATEGORIES } from "./constants.js";

const state = {
  user: null,
  profile: null,
  transactions: [],     // sorted newest first
  customCategories: [],
  budgets: {},          // { [categoryId]: amount }
  goals: [],
  recurring: [],
  loaded: { profile: false, transactions: false, categories: false, budgets: false, goals: false, recurring: false }
};

const listeners = new Set();
let scheduled = false;

export const getState = () => state;

export function setState(patch) {
  const { loaded, ...rest } = patch;
  Object.assign(state, rest);
  // Merge load flags instead of replacing them, so one listener can't reset another's flag.
  if (loaded) state.loaded = { ...state.loaded, ...loaded };
  if (!scheduled) {
    scheduled = true;
    queueMicrotask(() => {
      scheduled = false;
      listeners.forEach(fn => { try { fn(state); } catch (e) { console.error(e); } });
    });
  }
}

export function markLoaded(key) { setState({ loaded: { [key]: true } }); }

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function resetState() {
  Object.assign(state, {
    user: null, profile: null, transactions: [], customCategories: [], budgets: {},
    goals: [], recurring: [],
    loaded: { profile: false, transactions: false, categories: false, budgets: false, goals: false, recurring: false }
  });
}

/* ---------- Category helpers ---------- */
export function allCategories(type) {
  const list = [...DEFAULT_CATEGORIES, ...state.customCategories.map(c => ({ ...c, custom: true }))];
  return type ? list.filter(c => c.type === type) : list;
}

const UNKNOWN = { id: "unknown", name: "Uncategorised", icon: "❔", color: "#94a3b8", type: "expense" };
export function getCategory(id) {
  return allCategories().find(c => c.id === id) || { ...UNKNOWN, id };
}
export const categoryExists = id => allCategories().some(c => c.id === id);
