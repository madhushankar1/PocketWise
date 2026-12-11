/** Logic for index.html (login), register.html and forgot-password.html. */
import {
  auth, db, firebaseReady, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword,
  sendPasswordResetEmail, sendEmailVerification, updateProfile, setPersistence,
  browserLocalPersistence, browserSessionPersistence, doc, setDoc
} from "./firebase.js";
import { $, friendlyError, passwordProblem, showFormErrors, applyTheme } from "./utils.js";
import { hydrateIcons, icon } from "./icons.js";
import { setLoading, toast } from "./ui.js";
import { defaultProfile } from "./db.js";

const page = document.body.dataset.page;
const form = $("#auth-form");
const formError = $("#form-error");
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
let busy = false; // suppress auto-redirect while registering

applyTheme();
hydrateIcons();
if (!firebaseReady) $("#config-warning").hidden = false;

// Already signed in? Go straight to the app.
onAuthStateChanged(auth, user => {
  if (user && !busy && page !== "forgot") location.replace("app.html");
});

document.addEventListener("click", e => {
  const t = e.target.closest("[data-toggle-pw]");
  if (!t) return;
  const input = t.parentElement.querySelector("input");
  const show = input.type === "password";
  input.type = show ? "text" : "password";
  t.innerHTML = icon(show ? "x" : "eye");
  t.setAttribute("aria-label", show ? "Hide password" : "Show password");
});

form.addEventListener("submit", async e => {
  e.preventDefault();
  formError.textContent = "";
  const v = Object.fromEntries(new FormData(form));
  v.email = (v.email || "").trim();
  const errors = {};
  if (!EMAIL_RE.test(v.email)) errors.email = "Enter a valid email address";

  if (page === "login") {
    if (!v.password) errors.password = "Enter your password";
  } else if (page === "register") {
    if (!v.name?.trim()) errors.name = "Enter your name";
    const p = passwordProblem(v.password);
    if (p) errors.password = p;
    else if (v.password !== v.confirm) errors.confirm = "Passwords don't match";
  }
  showFormErrors(form, errors);
  if (Object.keys(errors).length) return;
  if (!firebaseReady) { formError.textContent = "Firebase isn't configured yet. See README.md."; return; }

  const btn = form.querySelector("button[type=submit]");
  setLoading(btn, true, { login: "Signing in…", register: "Creating account…", forgot: "Sending…" }[page]);
  try {
    if (page === "login") {
      await setPersistence(auth, v.remember ? browserLocalPersistence : browserSessionPersistence);
      await signInWithEmailAndPassword(auth, v.email, v.password);
      location.replace("app.html");
    } else if (page === "register") {
      busy = true;
      await setPersistence(auth, browserLocalPersistence);
      const { user } = await createUserWithEmailAndPassword(auth, v.email, v.password);
      const name = v.name.trim().slice(0, 60);
      await updateProfile(user, { displayName: name });
      await setDoc(doc(db, "users", user.uid), defaultProfile(user, name));
      sendEmailVerification(user).catch(() => {}); // non-blocking
      toast("Account created! Check your inbox to verify your email.", "success");
      setTimeout(() => location.replace("app.html"), 700);
    } else {
      await sendPasswordResetEmail(auth, v.email);
      const ok = $("#form-success");
      ok.hidden = false;
      ok.textContent = `If an account exists for ${v.email}, a reset link is on its way. Check your inbox and spam folder.`;
      form.reset();
    }
  } catch (err) {
    console.error(err);
    busy = false;
    // Don't reveal whether an email is registered on the reset page.
    if (page === "forgot" && err.code === "auth/user-not-found") {
      $("#form-success").hidden = false;
      $("#form-success").textContent = `If an account exists for ${v.email}, a reset link is on its way.`;
    } else {
      formError.textContent = friendlyError(err);
    }
  } finally {
    setLoading(btn, false);
  }
});
