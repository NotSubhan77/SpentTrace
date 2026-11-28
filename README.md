# SpendTrace `v0.00.1`

A sleek, monochrome personal & business finance desktop application built with **Next.js 15 + React 19 + Tailwind CSS v4 + Framer Motion + Recharts**, wrapped in **Electron 35** with a local **SQLite** database (`node:sqlite`) and live **SpendTrace AI** (Gemini API).

## Highlights in `v0.00.1`

- **Split Transactions Ledger**: Dedicated **Debits** (default) and **Credits** views with wallet, category, project, tax-deductible, and CSV import/export support.
- **AI-Tailored Collection Lifecycles**: Customize statuses per collection (e.g., `Wishlist`, `Owned`, `Purchased`, `Gifted`, `Refunded`, `Pre-Ordered`, `Returned`) or let SpendTrace AI generate sector-specific statuses.
- **Finance Hub**: Invoices (create, edit, mark paid, undo paid, export printable HTML), P&L & Tax Reserve Estimator (Month/Year toggle + smooth tax slider), Multi-Wallet balances, and Margin/Loan calculators.
- **Analytics & Goals**: Optimized **Category Limits vs. Actual** (shows all categories including newly created ones with inline limit edit), plus editable **Savings Goals** and **Recurring Bills**.
- **9 Combinable Industry Presets**: Personal & Gamer, Freelancer & Creator, Business & Startup, Student Life, Retail & E-Commerce, Family & Household, Healthcare & Clinic, Real Estate & Property, Food & Hospitality.
- **14 Global Currencies + Location Auto-Detect**: Indian Rupee (`₹ INR`), USD, EUR, GBP, AED, JPY, CAD, AUD, SGD, CHF, CNY, BRL, KRW, ZAR with automatic locale/timezone detection.
- **Local SQLite + Google Drive Auto-Backup**: Schedule automatic SQLite snapshots every **1 / 7 / 14 / 30 days**, sync via Google Drive Desktop folder or direct Google Drive REST API upload, plus typed **`SpendTrace`** confirmation guard before wiping data.
- **Windows NSIS Installer & In-App Updater**: Registers cleanly in Windows Control Panel / Apps & Features + checks GitHub Releases directly inside Settings.
- **Landing Page Website**: Included at `website/index.html` and `docs/index.html` (GitHub Pages ready).

## Build & Package (Windows)

```powershell
# 1. Install dependencies & build Next.js static export (out/)
npm install
npm run build:web

# 2. Launch SpendTrace directly in Electron
npm run electron

# 3. Build Windows NSIS Setup Installer (Control Panel) + Portable EXE
npm run dist:win
```

Output installers are created in `dist/`:
- `dist/SpendTrace-Setup-0.0.1.exe` — Full Windows installer (Control Panel + Start Menu + Desktop shortcut)
- `dist/SpendTrace-Portable-0.0.1.exe` — Standalone portable executable

## Database Location

Data is stored locally in SQLite WAL mode at:
```text
%LOCALAPPDATA%\ActualRS\Tracker\data\tracker-v2.sqlite
```
