/**
 * Firestore data layer. All user data lives under users/{uid}/... and is
 * protected by firestore.rules so a user can only ever touch their own documents.
 *
 * users/{uid}                    profile & settings
 * users/{uid}/transactions/{id}  income & expense entries
 * users/{uid}/categories/{id}    custom categories
 * users/{uid}/budgets/{catId}    per-category monthly budgets
 * users/{uid}/goals/{id}         savings goals
 * users/{uid}/recurring/{id}     recurring transaction rules
 */
import {
  db, collection, doc, getDoc, setDoc, updateDoc, deleteDoc, onSnapshot, query, orderBy,
  getDocs, writeBatch, runTransaction, serverTimestamp, increment, deleteField
} from "./firebase.js";
import { getState, setState, markLoaded } from "./state.js";
import { todayStr, round2, parseAmount } from "./utils.js";
import { uploadReceipt, deleteReceiptFile } from "./storage.js";
import { occurrencesBetween, recurringTxId } from "./recurring-engine.js";

const uid = () => {
  const u = getState().user;
  if (!u) throw new Error("Not signed in");
  return u.uid;
};
const userRef = () => doc(db, "users", uid());
const col = name => collection(db, "users", uid(), name);
const docsOf = snap => snap.docs.map(d => ({ id: d.id, ...d.data() }));

/* ---------------- Realtime listeners ---------------- */
export function startListeners(onError) {
  const handleErr = key => err => { console.error(`[${key}]`, err); markLoaded(key); onError?.(err); };
  const unsubs = [
    onSnapshot(userRef(), snap => {
      setState({ profile: snap.exists() ? snap.data() : null }); markLoaded("profile");
    }, handleErr("profile")),
    onSnapshot(query(col("transactions"), orderBy("date", "desc")), snap => {
      const list = docsOf(snap).sort((a, b) =>
        b.date.localeCompare(a.date) || (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
      setState({ transactions: list }); markLoaded("transactions");
    }, handleErr("transactions")),
    onSnapshot(col("categories"), snap => {
      setState({ customCategories: docsOf(snap).sort((a, b) => a.name.localeCompare(b.name)) }); markLoaded("categories");
    }, handleErr("categories")),
    onSnapshot(col("budgets"), snap => {
      setState({ budgets: Object.fromEntries(snap.docs.map(d => [d.id, d.data().amount])) }); markLoaded("budgets");
    }, handleErr("budgets")),
    onSnapshot(col("goals"), snap => {
      setState({ goals: docsOf(snap).sort((a, b) => (a.targetDate || "").localeCompare(b.targetDate || "")) }); markLoaded("goals");
    }, handleErr("goals")),
    onSnapshot(col("recurring"), snap => {
      setState({ recurring: docsOf(snap).sort((a, b) => a.title.localeCompare(b.title)) }); markLoaded("recurring");
    }, handleErr("recurring"))
  ];
  return () => unsubs.forEach(u => u());
}

/* ---------------- Profile ---------------- */
export async function ensureProfile(user) {
  const ref = doc(db, "users", user.uid);
  const snap = await getDoc(ref);
  if (!snap.exists()) {
    await setDoc(ref, defaultProfile(user));
  }
}

export function defaultProfile(user, displayName) {
  return {
    displayName: (displayName || user.displayName || "").slice(0, 60),
    email: user.email || "",
    currency: "INR",
    monthlyBudget: 0,
    theme: localStorage.getItem("theme") || "light",
    reminderEnabled: false,
    reminderTime: "21:00",
    pinEnabled: false,
    startDate: todayStr(),
    createdAt: serverTimestamp()
  };
}

export const updateProfileDoc = data => updateDoc(userRef(), { ...data, updatedAt: serverTimestamp() });

/* ---------------- Transactions ---------------- */
function cleanTx(data) {
  const out = {
    title: data.title.trim(),
    amount: round2(parseAmount(data.amount)),
    type: data.type,
    category: data.category,
    date: data.date,
    paymentMethod: data.paymentMethod,
    description: (data.description || "").trim()
  };
  return out;
}

/** Creates a transaction (and uploads its receipt if given). Returns the new id. */
export async function addTransaction(data, receiptFile) {
  const ref = doc(col("transactions"));
  await setDoc(ref, { ...cleanTx(data), createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
  if (receiptFile) await attachReceipt(ref.id, receiptFile);
  return ref.id;
}

export async function updateTransaction(id, data, receiptFile) {
  await updateDoc(doc(col("transactions"), id), { ...cleanTx(data), updatedAt: serverTimestamp() });
  if (receiptFile) await attachReceipt(id, receiptFile);
}

export async function deleteTransaction(tx) {
  await deleteDoc(doc(col("transactions"), tx.id));
  if (tx.receiptPath) await deleteReceiptFile(tx.receiptPath).catch(e => console.warn("Receipt cleanup failed", e));
}

export async function attachReceipt(txId, file) {
  const existing = getState().transactions.find(t => t.id === txId);
  const info = await uploadReceipt(uid(), txId, file);
  await updateDoc(doc(col("transactions"), txId), { ...info, updatedAt: serverTimestamp() });
  if (existing?.receiptPath && existing.receiptPath !== info.receiptPath) {
    await deleteReceiptFile(existing.receiptPath).catch(() => {});
  }
}

export async function removeReceipt(tx) {
  await deleteReceiptFile(tx.receiptPath);
  await updateDoc(doc(col("transactions"), tx.id), {
    receiptPath: deleteField(), receiptUrl: deleteField(), updatedAt: serverTimestamp()
  });
}

/* ---------------- Categories ---------------- */
export async function saveCategory(data, id) {
  const payload = { name: data.name.trim(), icon: data.icon, color: data.color, type: data.type };
  if (id) return updateDoc(doc(col("categories"), id), payload);
  const ref = doc(col("categories"));
  await setDoc(ref, { ...payload, createdAt: serverTimestamp() });
  return ref.id;
}

/** Deletes a custom category, moving its transactions/recurring rules to the fallback category. */
export async function deleteCategory(category, fallbackId) {
  const { transactions, recurring } = getState();
  const refs = [
    ...transactions.filter(t => t.category === category.id).map(t => doc(col("transactions"), t.id)),
    ...recurring.filter(r => r.category === category.id).map(r => doc(col("recurring"), r.id))
  ];
  for (let i = 0; i < refs.length; i += 400) {
    const batch = writeBatch(db);
    refs.slice(i, i + 400).forEach(r => batch.update(r, { category: fallbackId }));
    await batch.commit();
  }
  const batch = writeBatch(db);
  batch.delete(doc(col("categories"), category.id));
  batch.delete(doc(col("budgets"), category.id));
  await batch.commit();
  return refs.length;
}

/* ---------------- Budgets ---------------- */
export const setMonthlyBudget = amount => updateProfileDoc({ monthlyBudget: round2(amount) });
export function setCategoryBudget(categoryId, amount) {
  const ref = doc(col("budgets"), categoryId);
  return amount > 0 ? setDoc(ref, { amount: round2(amount), updatedAt: serverTimestamp() }) : deleteDoc(ref);
}

/* ---------------- Goals ---------------- */
export async function saveGoal(data, id) {
  const payload = {
    name: data.name.trim(), target: round2(data.target), targetDate: data.targetDate || "",
    icon: data.icon || "🎯", updatedAt: serverTimestamp()
  };
  if (id) return updateDoc(doc(col("goals"), id), payload);
  const ref = doc(col("goals"));
  await setDoc(ref, { ...payload, saved: round2(data.saved || 0), createdAt: serverTimestamp() });
  return ref.id;
}
export const adjustGoal = (id, delta) =>
  updateDoc(doc(col("goals"), id), { saved: increment(round2(delta)), updatedAt: serverTimestamp() });
export const setGoalSaved = (id, saved) =>
  updateDoc(doc(col("goals"), id), { saved: round2(saved), updatedAt: serverTimestamp() });
export const deleteGoal = id => deleteDoc(doc(col("goals"), id));

/* ---------------- Recurring ---------------- */
export async function saveRecurring(data, id) {
  const payload = {
    title: data.title.trim(), amount: round2(parseAmount(data.amount)), type: data.type,
    category: data.category, paymentMethod: data.paymentMethod, frequency: data.frequency,
    startDate: data.startDate, endDate: data.endDate || "", description: (data.description || "").trim(),
    active: data.active !== false, updatedAt: serverTimestamp()
  };
  if (id) return updateDoc(doc(col("recurring"), id), payload);
  const ref = doc(col("recurring"));
  await setDoc(ref, { ...payload, lastGenerated: "", createdAt: serverTimestamp() });
  return ref.id;
}
/** Pause/resume. On resume, `skipUntil` marks the paused period as handled so it isn't back-filled. */
export const setRecurringActive = (id, active, skipUntil) =>
  updateDoc(doc(col("recurring"), id), {
    active, ...(skipUntil ? { lastGenerated: skipUntil } : {}), updatedAt: serverTimestamp()
  });
export const deleteRecurring = id => deleteDoc(doc(col("recurring"), id));

/**
 * Creates any due transactions for active recurring rules.
 * Duplicate-safe: each generated transaction has a deterministic id (rec_{rule}_{date}),
 * and the rule's `lastGenerated` marker is advanced inside the same Firestore
 * transaction, so two open tabs/devices can never create the same entry twice —
 * and an entry the user deleted is not re-created.
 */
export async function processRecurring() {
  const today = todayStr();
  let created = 0;
  for (const rule of getState().recurring) {
    if (!rule.active || !occurrencesBetween(rule, rule.lastGenerated, today).length) continue;
    try {
      created += await runTransaction(db, async tr => {
        const ruleRef = doc(col("recurring"), rule.id);
        const snap = await tr.get(ruleRef);
        if (!snap.exists()) return 0;
        const fresh = { id: snap.id, ...snap.data() };
        if (!fresh.active) return 0;
        const dates = occurrencesBetween(fresh, fresh.lastGenerated, today);
        dates.forEach(date => {
          tr.set(doc(col("transactions"), recurringTxId(fresh.id, date)), {
            title: fresh.title, amount: fresh.amount, type: fresh.type, category: fresh.category,
            date, paymentMethod: fresh.paymentMethod, description: fresh.description || "",
            recurringId: fresh.id, createdAt: serverTimestamp(), updatedAt: serverTimestamp()
          });
        });
        if (dates.length) tr.update(ruleRef, { lastGenerated: dates[dates.length - 1] });
        return dates.length;
      });
    } catch (err) {
      console.error("Recurring generation failed for", rule.id, err);
    }
  }
  return created;
}

/* ---------------- Account deletion ---------------- */
export async function deleteAllUserData() {
  const names = ["transactions", "categories", "budgets", "goals", "recurring"];
  const receipts = getState().transactions.filter(t => t.receiptPath).map(t => t.receiptPath);
  for (const p of receipts) await deleteReceiptFile(p).catch(() => {});
  for (const name of names) {
    const snap = await getDocs(col(name));
    for (let i = 0; i < snap.docs.length; i += 400) {
      const batch = writeBatch(db);
      snap.docs.slice(i, i + 400).forEach(d => batch.delete(d.ref));
      await batch.commit();
    }
  }
  await deleteDoc(userRef());
}

