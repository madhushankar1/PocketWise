/** Profile, preferences, reminders, PIN, password and account deletion. */
import {
  auth, updateProfile, updatePassword, reauthenticateWithCredential, EmailAuthProvider, deleteUser
} from "../firebase.js";
import { $, initials, showFormErrors, sha256, passwordProblem, setCurrency, friendlyError } from "../utils.js";
import { CURRENCIES } from "../constants.js";
import { getState } from "../state.js";
import { updateProfileDoc, deleteAllUserData } from "../db.js";
import { toast, withButton, promptDialog, confirmDialog, setSegmented } from "../ui.js";
import { setTheme, logout } from "../app.js";

export function init() {
  $("#set-currency").innerHTML = CURRENCIES.map(c => `<option value="${c.code}">${c.label}</option>`).join("");

  $("#profile-form").addEventListener("submit", async e => {
    e.preventDefault();
    const form = e.currentTarget;
    const name = form.elements.displayName.value.trim();
    const err = !name ? "Name is required" : name.length > 60 ? "Max 60 characters" : null;
    showFormErrors(form, err ? { displayName: err } : {});
    if (err) return;
    await withButton(form.querySelector("button[type=submit]"), async () => {
      await updateProfile(auth.currentUser, { displayName: name });
      await updateProfileDoc({ displayName: name });
    }, { success: "Profile updated" });
  });

  $("#set-theme").addEventListener("click", e => {
    const b = e.target.closest("button[data-value]");
    if (!b) return;
    setSegmented($("#set-theme"), b.dataset.value);
    setTheme(b.dataset.value);
  });

  $("#prefs-form").addEventListener("submit", async e => {
    e.preventDefault();
    const currency = $("#set-currency").value;
    if (!CURRENCIES.some(c => c.code === currency)) return toast("Choose a valid currency", "error");
    await withButton(e.currentTarget.querySelector("button[type=submit]"), async () => {
      await updateProfileDoc({ currency });
      setCurrency(currency);
    }, { success: "Preferences saved" });
  });

  $("#reminder-form").addEventListener("submit", async e => {
    e.preventDefault();
    const form = e.currentTarget;
    const enabled = form.elements.reminderEnabled.checked;
    const time = form.elements.reminderTime.value || "21:00";
    if (!/^\d{2}:\d{2}$/.test(time)) return toast("Choose a valid time", "error");
    await withButton(form.querySelector("button[type=submit]"), () =>
      updateProfileDoc({ reminderEnabled: enabled, reminderTime: time }),
      { success: enabled ? `Daily reminder set for ${time}` : "Daily reminder turned off" });
  });

  $("#notif-permission").addEventListener("click", async () => {
    if (!("Notification" in window)) return toast("This browser doesn't support notifications.", "warning");
    const res = await Notification.requestPermission();
    toast(res === "granted" ? "Browser notifications enabled" : "Notifications were not allowed. In-app reminders will still work.", res === "granted" ? "success" : "warning");
    render();
  });

  $("#pin-set").addEventListener("click", setPin);
  $("#pin-remove").addEventListener("click", removePin);
  $("#pw-change").addEventListener("click", changePassword);
  $("#settings-logout").addEventListener("click", logout);
  $("#account-delete").addEventListener("click", deleteAccount);
}

export function render() {
  const { user, profile } = getState();
  if (!user) return;
  const name = profile?.displayName || user.displayName || "";
  $("#set-avatar").textContent = initials(name, user.email);
  $("#set-name-display").textContent = name || "Your account";
  $("#set-email").textContent = user.email;
  $("#set-verified").innerHTML = user.emailVerified ? `<span class="pill pill-success">Email verified</span>` : `<span class="pill pill-warn">Email not verified</span>`;
  const pf = $("#profile-form");
  if (document.activeElement !== pf.elements.displayName) pf.elements.displayName.value = name;
  if (document.activeElement !== $("#set-currency")) $("#set-currency").value = profile?.currency || "INR";
  setSegmented($("#set-theme"), document.documentElement.dataset.theme);
  const rf = $("#reminder-form");
  rf.elements.reminderEnabled.checked = !!profile?.reminderEnabled;
  if (document.activeElement !== rf.elements.reminderTime) rf.elements.reminderTime.value = profile?.reminderTime || "21:00";
  const perm = "Notification" in window ? Notification.permission : "unsupported";
  $("#notif-permission").hidden = perm === "granted" || perm === "unsupported";
  $("#pin-status").textContent = profile?.pinEnabled ? "PIN lock is on. You'll be asked for it each time you open the app." : "Ask for a 4–6 digit PIN when the app opens.";
  $("#pin-set").textContent = profile?.pinEnabled ? "Change PIN" : "Set PIN";
  $("#pin-remove").hidden = !profile?.pinEnabled;
}

const pinValid = v => (/^\d{4,6}$/.test(v) ? null : "PIN must be 4–6 digits");

async function setPin() {
  const pin = await promptDialog({ title: "Set app PIN", message: "This adds a quick lock on this app. Your account itself is still protected by your password.", label: "New PIN (4–6 digits)", type: "password", inputMode: "numeric", validate: pinValid, confirmText: "Next" });
  if (pin === null) return;
  const again = await promptDialog({ title: "Confirm PIN", label: "Re-enter PIN", type: "password", inputMode: "numeric", validate: v => (v === pin ? null : "PINs don't match"), confirmText: "Save PIN" });
  if (again === null) return;
  const uid = getState().user.uid;
  try {
    await updateProfileDoc({ pinEnabled: true, pinHash: await sha256(`${uid}:${pin}`) });
    try { sessionStorage.setItem(`pin-unlocked-${uid}`, "1"); } catch { /* ignore */ }
    toast("PIN lock enabled", "success");
  } catch (err) { toast(friendlyError(err), "error"); }
}

async function removePin() {
  const { user, profile } = getState();
  const pin = await promptDialog({ title: "Remove PIN", label: "Current PIN", type: "password", inputMode: "numeric", confirmText: "Remove PIN" });
  if (pin === null) return;
  if (await sha256(`${user.uid}:${pin}`) !== profile.pinHash) return toast("Incorrect PIN", "error");
  try {
    await updateProfileDoc({ pinEnabled: false, pinHash: "" });
    toast("PIN lock removed", "success");
  } catch (err) { toast(friendlyError(err), "error"); }
}

async function reauth(message) {
  const pw = await promptDialog({ title: "Confirm your password", message, label: "Current password", type: "password", confirmText: "Continue", validate: v => (v ? null : "Enter your password") });
  if (pw === null) return false;
  const user = auth.currentUser;
  await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, pw));
  return true;
}

async function changePassword() {
  try {
    if (!(await reauth("For security, confirm your current password first."))) return;
    const pw = await promptDialog({ title: "New password", label: "New password", type: "password", validate: passwordProblem, confirmText: "Next" });
    if (pw === null) return;
    const again = await promptDialog({ title: "Confirm new password", label: "Re-enter new password", type: "password", validate: v => (v === pw ? null : "Passwords don't match"), confirmText: "Change password" });
    if (again === null) return;
    await updatePassword(auth.currentUser, pw);
    toast("Password changed", "success");
  } catch (err) { toast(friendlyError(err), "error"); }
}

async function deleteAccount() {
  const ok = await confirmDialog({ title: "Delete your account?", message: "All your transactions, budgets, goals, categories, recurring rules and receipts will be permanently deleted.", confirmText: "Yes, delete everything", danger: true });
  if (!ok) return;
  try {
    if (!(await reauth("Enter your password to permanently delete your account."))) return;
    toast("Deleting your data…", "info");
    await deleteAllUserData();
    await deleteUser(auth.currentUser);
    try { localStorage.removeItem("dash-period"); } catch { /* ignore */ }
    location.replace("index.html");
  } catch (err) { toast(friendlyError(err), "error", { timeout: 8000 }); }
}
