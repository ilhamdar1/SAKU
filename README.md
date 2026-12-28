# SAKU — Personal Finance Tracker

A personal finance tracker for Android. **100% offline**: no internet, ads, CDN, or demo data. All data (transactions, budgets, savings goals, profile) is stored locally on the device.

The interface is built with HTML + CSS + JavaScript bundled inside the APK and displayed in a single `WebView`, so the APK stays small (~1.5 MB) and needs no server updates.

## Download

Ready-to-install APK (debug build, Android 7.0+):

**[⬇ Download SAKU.apk](https://github.com/ilhamdar1/SAKU/raw/main/SAKU.apk)** — 1.5 MB

How to install:
1. Download `SAKU.apk` to your phone.
2. Open the file and allow "Install unknown apps" for your browser/file manager if prompted.
3. Done — no account needed, ready to use.

## Features

- Short onboarding, then a dashboard with **Total Balance = all income − all expenses**, this month's income/expenses, and recent transactions
- **User Mode** on first launch: Student (no budgets or wallets/bank accounts) or Adult (full features). Can be changed anytime in Profile.
- Add transactions with a numeric keypad (or type directly) + category + note + receipt photo
- Transaction history, filters, search, and transaction details (edit/delete)
- **Multi Wallet**: manage multiple wallets (Cash, Bank, E-wallet, Savings, Other) with opening balances, archive/delete, transfers between wallets (does not change total wealth), balance distribution, most active wallet, and transfer history. Balances are always calculated from transactions + transfers, never stored.
- **Recurring Transactions**: daily, weekly, monthly, or yearly income/expense rules (day 31 automatically adjusts to month end), manual confirmation (default) or auto-posting, skip/pause rules, local reminders on due day, overdue, and unconfirmed states. No duplicate transactions for the same schedule.
- Financial reports: income/expense summary and charts by category
- **Financial Insights** (on the Reports page): spending analysis by category, this month vs last month comparison (no division by zero), daily averages (per calendar day & per active day), and end-of-month forecast labeled "Estimate"
- **Smart Budget**: monthly/yearly budgets per category with configurable warning thresholds (default 50/80/100/110%), previous-month leftover rollover (computed on read, never written back), 6-month budget vs actual comparison, most frequently overrun categories, trends, and recommendations based on the last 3 months' average (suggestions only)
- **Advanced Savings Goals**: multiple goals with priority (High/Medium/Low), deadline, and completion status; contributions are recorded in a ledger `{ id, goalId, amount, date, walletId }` that reduces the source wallet balance (money is never double-counted), contribution history can be undone, completed goals stay as history with an option to create a new goal, completion projection from the monthly plan or last 3 months' average, plus a What If simulation (suggestions only) that fills the highest priority first and overflows to the next goals
- Profile, switch **Light/Dark** theme, reset data
- **Backup & Restore**: save all data to a JSON file via Storage Access Framework (optionally password-protected, AES-GCM + PBKDF2), restore with validation + summary + confirmation (all-or-nothing), export transactions to CSV, daily automatic backup in the app's private storage
- Phone back button returns to the previous page instead of exiting the app immediately

## Screenshots

| Light | Dark | Add Transaction |
| --- | --- | --- |
| ![Home light](screenshots/1-home-terang.png) | ![Home dark](screenshots/2-home-gelap.png) | ![Add transaction](screenshots/3-tambah-transaksi.png) |

## Project Structure

```
app/src/main/
├── java/com/rais/saku/MainActivity.java   # WebView host, back handler, SAF backup bridge
├── AndroidManifest.xml
└── assets/
    ├── 01-onboarding/ … 12-wallets/   # 10 app pages
    ├── saku-store.js        # state, localStorage, theme, transactions
    ├── saku-backup.js       # JSON backup, validation, atomic restore, CSV, encryption
    ├── js/core/             # pure engines (no DOM/storage): analytics, forecast, wallet, recurring, budget, savings
    ├── js/services/         # glue from engines to SakuStore (read-only)
    ├── js/ui/               # Financial Insights rendering
    ├── saku-ui.css          # components + light & dark palettes
    ├── saku-tailwind.css    # locally compiled Tailwind
    ├── saku-fonts.css + fonts/   # local fonts (no CDN)
    └── logo.png
```

## Build from Source

Requires Android Studio (or JDK 17+) and the Android SDK.

```bash
git clone https://github.com/ilhamdar1/SAKU.git
cd SAKU
./gradlew assembleDebug
# output: app/build/outputs/apk/debug/app-debug.apk
```

You can also open it directly in Android Studio: **File → Open** → choose the project folder → Run.

## Technical Notes

- Data is stored in WebView `localStorage`, so it is lost when the app is uninstalled or its data is cleared.
- The back button is handled in `MainActivity` (`web.canGoBack()` → `web.goBack()`), with `android:enableOnBackInvokedCallback="false"` so it keeps working on newer Android versions.
- Dark mode uses color token remapping in `saku-ui.css` (not a separate page), following the Material 3 design palette.
- File requests (receipt photos) use Android's built-in file chooser via `WebChromeClient`.
- JSON backup files use the format `{ app: "SAKU", backupVersion: 5, createdAt, data }`. Older versions are migrated in `saku-backup.js` (`MIGRATIONS`); newer versions are rejected with a clear message. v1 backups automatically get a default "Dompet Utama" wallet and legacy transactions are mapped to it; backups also carry wallets, transfers, recurring rules, budgets, savings goals, and savings contributions (v2 -> v3 adds an empty recurring list; v3 -> v4 converts old budgets `{category, limit, month}` to the new shape; v4 -> v5 adds an empty contributions ledger); CSV adds a Wallet column. Backups also store the user mode (`usageType`); older backups without the field default to Adult.
- Restore is atomic: all data is written to memory first, read back for verification, and rolled back to the previous state if anything fails. Before restoring, the current state is automatically snapshotted to the automatic backup.
- Financial Insights are computed purely in local JavaScript from expense transactions (income is ignored). The engines in `js/core/` do not touch DOM/storage and can be tested in Node: `node tests/phase2-insights.test.js`, `node tests/phase3-wallet.test.js`, `node tests/phase3-recurring.test.js`, `node tests/phase3-budget.test.js`, and `node tests/phase4-savings.test.js`. Month-over-month comparison uses `(current − previous) / previous × 100%`; if last month had no expenses, the percentage is omitted and the UI shows "Data pembanding tidak tersedia" ("Comparison data unavailable"). End-of-month forecast = `average daily spending × number of days` and is always labeled as an estimate (becomes final once the month is over).
- Wallet balance = opening balance + income − expenses + incoming transfers − outgoing transfers (recalculated from the ledger). Wallets with transactions cannot be deleted, only archived; archived wallets still appear in old history but cannot be used for new transactions/transfers. At least one active wallet is required.
- Recurring transactions are stored as rules; new transactions are created on confirmation or on the due date for auto-flagged rules. The dedupe key `recurringRuleId + occurrenceDate` prevents duplicate entries. Reminders are scheduled via local AlarmManager (no internet) and rescheduled after reboot.
- Budgets are stored as `{ id, categoryId, amount, period, startDate, endDate, rollover, thresholds, notified, createdAt }`. The `js/core/budget-engine.js` engine computes usage only from expense transactions of the same category within the budget date range, chains rollover for monthly budgets only (up to 240 months), records threshold alerts per month in `notified` so they do not fire twice, and 3-month recommendations are suggestions only that can be used to fill the form. Legacy budget data without `id` can still be read, edited, and deleted.
- Savings goals are stored as `{ id, name, targetAmount, savedAmount, targetDate, priority, monthlyPlan, status, completedAt, createdAt, icon }`; `savedAmount` is only the opening balance for legacy data, while new money is recorded in the `saku_contributions` ledger. The `js/core/savings-engine.js` engine computes progress, projection (monthly plan, or average of the last 3 months' contributions if the plan is 0), monthly requirement against the deadline, priority ordering, and a What If simulation without writing any data. Wallet balance = opening balance + income − expenses + transfers − savings contributions. Goals automatically become completed when saved >= target (with a completion date); undoing a contribution restores active status and the wallet balance.
