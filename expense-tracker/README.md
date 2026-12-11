# Paisa: Personal Expense Tracker

A responsive expense tracker built with **HTML, CSS, Vanilla JavaScript, Firebase (Auth, Firestore, Storage) and Chart.js**. It has no frameworks and no build step.

## Folder structure

```
expense-tracker/
├── index.html              Login
├── register.html           Sign up
├── forgot-password.html    Password reset
├── app.html                Protected app (all views + modals)
├── css/
│   ├── base.css            Design tokens, light/dark themes, forms, buttons, toasts
│   ├── auth.css            Auth pages
│   ├── layout.css          Sidebar, topbar, mobile bottom nav
│   └── components.css      Cards, lists, charts, calendar, goals, modals, tables
├── js/
│   ├── firebase-config.js  ← put YOUR Firebase web config here
│   ├── firebase.js         Loads & initialises the Firebase SDK (single import point)
│   ├── auth-pages.js       Login / register / forgot-password logic
│   ├── app.js              Auth guard, data listeners, PIN lock, router
│   ├── state.js            Reactive store + category helpers
│   ├── db.js               All Firestore CRUD + recurring generation
│   ├── storage.js          Receipt upload / delete (Firebase Storage)
│   ├── calc.js             Pure financial calculations (totals, budgets, series)
│   ├── insights.js         Rule-based smart insights (pluggable for AI later)
│   ├── recurring-engine.js Pure recurrence date logic
│   ├── reminders.js        Budget alerts, daily reminder, notification bell
│   ├── charts.js           Chart.js theme-aware helpers
│   ├── components.js, ui.js, icons.js, utils.js, constants.js
│   └── views/              dashboard, transactions, transaction-form, analytics,
│                           budget, goals, recurring, calendar, reports,
│                           categories, settings
├── firestore.rules         Firestore security rules (per-user + validation)
├── storage.rules           Storage rules (owner-only, images < 5 MB)
├── firestore.indexes.json
└── firebase.json           Firebase CLI config (rules + hosting)
```

## Firebase setup

1. Go to <https://console.firebase.google.com>, then **Add project**.
2. **Build → Authentication → Get started → Sign-in method** and enable **Email/Password**.
3. **Build → Firestore Database → Create database** (production mode, a region near you, e.g. `asia-south1`).
4. **Build → Storage → Get started.** This is only needed for receipts. New Storage buckets require the Blaze (pay-as-you-go) plan, though the free usage tier still applies. Without Storage the app still works; only receipt upload is unavailable.
5. **Project settings → General → Your apps → Web (`</>`)**. Register the app and copy the `firebaseConfig` object into `js/firebase-config.js`.
6. **Authentication → Settings → Authorized domains:** add the domain you'll host on. `localhost` is already included.
7. Deploy the security rules. You can paste `firestore.rules` and `storage.rules` into the console's *Rules* tabs, or use the CLI:
   ```bash
   npm install -g firebase-tools
   firebase login
   firebase use --add            # choose your project
   firebase deploy --only firestore:rules,storage
   ```

> The web config values aren't secrets. Security comes from Authentication plus the rules above. Never put service-account keys in this project.

## Running locally

The app uses ES modules, so serve it over HTTP. Opening the files with `file://` won't work.

```bash
cd expense-tracker
python3 -m http.server 5500      # or: npx serve .   or VS Code "Live Server"
```
Open <http://localhost:5500>.

To host on Firebase: `firebase deploy --only hosting`.

## Data model (Firestore)

```
users/{uid}                     profile: displayName, email, currency, monthlyBudget, theme,
                                reminderEnabled, reminderTime, pinEnabled, pinHash, startDate
users/{uid}/transactions/{id}   title, amount, type, category, date (YYYY-MM-DD), paymentMethod,
                                description, receiptPath?, receiptUrl?, recurringId?
users/{uid}/categories/{id}     name, icon, color, type        (custom categories)
users/{uid}/budgets/{catId}     amount                         (category budgets)
users/{uid}/goals/{id}          name, target, saved, targetDate, icon
users/{uid}/recurring/{id}      title, amount, type, category, paymentMethod, frequency,
                                startDate, endDate, active, lastGenerated
```
Queries use a single-field `orderBy("date")`, so no composite indexes are needed.

## Feature notes

- **Auth:** register (with email verification), login, "keep me signed in" (local vs session persistence), forgot password, and an auth guard on `app.html`.
- **Live updates:** Firestore `onSnapshot` listeners keep the dashboard, charts and reports in sync after every add, edit or delete, including changes made on other devices. The offline cache lets you keep working without a connection.
- **Recurring transactions:** each generated entry gets a deterministic ID, `rec_{ruleId}_{date}`. The rule's `lastGenerated` marker is advanced inside a Firestore transaction, so entries are never duplicated, even with two tabs open. An entry you delete is not re-created. Pausing and then resuming a rule skips the paused period.
- **Budgets:** a toast appears once per month when a budget passes 80% and again when it's exceeded. Persistent alerts show on the dashboard, the budget page and the notification bell.
- **Insights:** `js/insights.js` exposes `registerInsightProvider()` and `buildSummary()`. To add AI, send the summary to your own backend or Cloud Function that calls an LLM. Don't call an LLM API from the browser.
- **Reports:** the PDF uses jsPDF + AutoTable and the Excel export uses SheetJS. Both are loaded on demand from a CDN. Amounts in PDFs are shown as `INR 1,234.00` because the built-in PDF fonts have no ₹ glyph.
- **Daily reminders:** these are in-app (plus a browser notification if you allow it) and only work while the app is open. Reminders when the app is closed would need Firebase Cloud Messaging and a service worker.
- **PIN:** an optional convenience lock for a shared device. It's stored as a salted SHA-256 hash. Your account itself is still protected by your Firebase password.
- **Currency:** INR is the default. You can change the display currency in Settings. Amounts are not converted.
