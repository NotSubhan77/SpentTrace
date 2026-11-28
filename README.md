<div align="center">

<img src="electron/icons/icon.png" alt="SpendTrace Logo" width="88" height="88" />

# SpendTrace

### Universal Personal & Business Finance — Windows Desktop & Android Mobile

**Obsidian & Alabaster Liquid Glass UI &bull; Offline-First SQLite Vault &bull; Phone-First QR Wi-Fi Sync &bull; Live In-App OTA Updates &bull; SpendTrace AI Vision**

<p>
  <a href="https://github.com/NotSubhan77/SpentTrace/releases"><img src="https://img.shields.io/badge/Version-v0.00.14-7c3aed?style=for-the-badge" alt="Version v0.00.14" /></a>
  <img src="https://img.shields.io/badge/Windows-10%20%2F%2011%20(x64)-090a0d?style=for-the-badge&logo=windows&logoColor=white" alt="Windows 10/11" />
  <img src="https://img.shields.io/badge/Android-8.0%2B%20(APK)-0d9488?style=for-the-badge&logo=android&logoColor=white" alt="Android 8.0+" />
  <img src="https://img.shields.io/badge/Next.js%2015-React%2019-111318?style=for-the-badge&logo=next.js&logoColor=white" alt="Next.js 15 & React 19" />
  <img src="https://img.shields.io/badge/Electron%2035-Capacitor%206-6366f1?style=for-the-badge&logo=electron&logoColor=white" alt="Electron 35 & Capacitor 6" />
  <img src="https://img.shields.io/badge/Storage-Offline--First%20SQLite-ec4899?style=for-the-badge&logo=sqlite&logoColor=white" alt="Offline-First SQLite" />
</p>

<p>
  <a href="https://notsubhan77.github.io/SpentTrace/">🌐 Official Website</a> &bull;
  <a href="https://github.com/NotSubhan77/SpentTrace/releases">📦 Releases &amp; Downloads</a> &bull;
  <a href="https://notsubhan77.github.io/SpentTrace/privacy.html">🔒 Privacy Policy</a> &bull;
  <a href="https://notsubhan77.github.io/SpentTrace/terms.html">📄 Terms of Service</a>
</p>

</div>

---

## Overview

**SpendTrace** is a fast, privacy-first personal and business finance suite built from a single shared **Next.js 15 + React 19 + Tailwind CSS v4** codebase powering both **Windows Desktop (Electron 35 + built-in `node:sqlite`)** and **Android Mobile (Capacitor 6 + native Camera & Live OTA plugins)**.

Designed with a refined **Liquid Glass** aesthetic (**Obsidian Glass** dark mode & **Alabaster Glass** light mode accented with Electric Violet, Deep Indigo, Rose-Pink, and Champagne Gold), SpendTrace operates **100% offline-first** with zero mandatory cloud servers, instant **< 50ms tab switching**, **Phone-First QR Wi-Fi linking**, **Google Drive cloud backup**, and **Gemini AI** built directly into the workflow.

---

## Core Architecture

```mermaid
flowchart LR
    Phone["Android Phone (Primary Vault)\nCapacitor 6 + IndexedDB/SQLite\nCamera Receipt & QR Scanner"]
    PC["Windows Desktop (Companion)\nElectron 35 + SQLite WAL\nBuilt-in LAN Sync Server (:47821)"]
    GDrive["Google Drive\nWhatsApp-Style Cloud Backup\n(SpendTrace Backups folder)"]
    OTA["GitHub Live OTA Feed\nupdates/latest.json + bundle.json.gz\n(~870 KB hot code swap)"]
    AI["Gemini AI Engine\nVision Receipt Scanner, NLP Log\n& Live Financial Advisor"]

    Phone <-->|"QR Pair, 2-Way Merge & Remote Unlink (LAN Wi-Fi)"| PC
    PC <-->|"1-Click Encrypted OAuth Backup & Restore"| GDrive
    OTA -->|"Auto-Update (~2s, no reinstall)"| PC
    OTA -->|"Auto-Update (~2s via SpendTraceOtaPlugin)"| Phone
    Phone -.->|"Optional Live AI Calls"| AI
    PC -.->|"Built-in Live AI Calls"| AI
```

### Phone-First Companion Model
1. **Android = Primary Device**: Opens immediately into your on-device offline vault with a floating **Liquid Glass Capsule Bottom Dock** (`Home`, `Ledger`, `Lists`, `AI`, `More`).
2. **Windows = Linked Companion**: On launch, an unlinked Windows installation displays a **Liquid Glass QR Pairing Gate** (`DesktopLinkGate`) powered by the built-in local Wi-Fi server (`electron/lanSync.js`).
3. **Instant 2-Way Merge & Unlock**: Scanning the Windows QR code (or entering the 6-digit pairing code) from your Android phone merges both vaults by ID without losing any data, unlocks Windows immediately, and shares the AI configuration privately over your local Wi-Fi.
4. **Remote Unlink**: Unlinking your PC from Android **Settings → Linked Devices** (or from Windows) immediately locks Windows back to the QR Gate.

---

## Complete Feature Specifications

### 1. Ledger, Multi-Currency & Smart Imports
| Feature | Specification |
| :--- | :--- |
| **Split Debits & Credits Ledger** | Dedicated **Debits** (outflows) and **Credits** (inflows) switchers with context-aware **Record Entry / Record Credit**, **Scan Receipt / Scan Credit**, wallet filter, month vs. all-time toggle, tax-deductible toggle, and single-row horizontal category chips. |
| **AI Receipt & UPI Screenshot Scanner** | Built-in **Camera Capture** (`@capacitor/camera` on Android) and **Gallery / PDF** upload supporting GPay, PhonePe, Paytm, restaurant bills, Amazon & GST invoices. Includes a prominent **Debit \| Credit** mode toggle respected before and after scanning, plus automatic incoming payment/credit detection. |
| **Smart Bank / UPI CSV Importer** | Auto-detects bank/UPI statement columns, skips metadata headers, flags duplicate transactions automatically, runs batched Gemini AI categorization, and offers a 1-click **Debit / Credit** toggle pill on every row before committing. |
| **Live Multi-Currency Converter** | Supports **14 global currencies** (`₹ INR`, `$ USD`, `€ EUR`, `£ GBP`, `AED`, `¥ JPY`, `C$ CAD`, `A$ AUD`, `S$ SGD`, `CHF`, `CN¥`, `R$ BRL`, `₩ KRW`, `R ZAR`) with locale auto-detection and live FX rate conversion via `open.er-api.com` (with offline fallback). |
| **Global Command Palette (`Ctrl+K`)** | Instant keyboard navigation across tabs, collections, transactions, theme/privacy toggles, PDF export, App Lock, and plain-English AI Quick Log. |

### 2. SpendTrace AI Suite (Gemini Vision & NLP)
- **Plain-English Magic Quick Log**: Type *"Coffee 120, Uber 250, and Client AWS invoice 4800 deductible"* to log multiple categorized entries in one click.
- **Live Financial Chat Advisor**: Context-aware AI assistant grounded strictly in your live monthly budget, burn pace, YTD totals, collections, goals, bills, and invoices — with **Ask AI** and **AI Log** dual-mode composer.
- **Smart Insights & Analytics Verdict**: Generates executive monthly verdicts and actionable budget audits under 110 words.
- **AI-Tailored Collection Statuses**: Automatically designs sector-specific lifecycle statuses for any collection (e.g., `Wishlist`, `Owned`, `Purchased`, `Gifted`, `Refunded`, `Rented`, `Pre-Ordered`).

### 3. Collections, Analytics & Finance Hub
- **Collections & Lifecycle Planner**: Track wishlists, hardware, games, inventory, studio gear, or home upgrades with monthly allowances. Marking an item **Purchased** automatically syncs a linked debit transaction to your ledger; **Undo** cleanly reverts both.
- **Analytics & Goals**: Interactive Recharts visualizations (Spending Breakdown Donut, Daily Burn Pace vs. Ideal Pace, 6-Month Cashflow Bar Chart, Category Caps vs. Actual, Monthly Daily Intensity Calendar), editable **Savings Goals** with progress rings, and **Recurring Bills / Subscriptions** with 1-click Pay Month & Auto-Pay.
- **Pro Multi-Line Invoice Generator**: Create itemized invoices with quantities, unit rates, GST/Tax %, Discount %, payment terms, sender business profile, printable HTML export, and 1-click **Mark Paid** (auto-synced to Credits).
- **P&L, Tax Estimator & Multi-Wallet Hub**: Live Profit & Loss summary, adjustable tax reserve slider, CSV tax deduction export, multi-wallet balance tracking (Bank, Card, Cash, Savings, Business, Investment) with inter-wallet transfers, and Margin/Loan calculators.
- **People & Split Expenses (IOUs)**: Track money lent or borrowed, split bills equally across multiple people (with/without including yourself), and settle partially or in full with automatic ledger sync.
- **Branded Executive PDF Reports**: Generates print-ready Monthly and Annual financial PDF reports natively via Electron `BrowserWindow.printToPDF()` (and printable HTML reports on mobile).
- **9 Combinable Industry Presets**: `Personal & Gamer`, `Freelancer & Creator`, `Business & Startup`, `Student Life`, `Retail & E-Commerce`, `Family & Household`, `Healthcare & Clinic`, `Real Estate & Property`, and `Food & Hospitality`.

### 4. Security, Backups, Alerts & Performance
- **Dedicated App Lock & Security Section**:
  - Salted **SHA-256** hashed 4–6 digit PIN lock screen (`PinLockScreen`)
  - Configurable **Idle Auto-Lock Timeout** (`Startup Only`, `1m`, `5m`, `15m`, `30m`) + instant header Lock button
  - 1-click **Privacy Mode** masking all monetary values across the entire UI
  - Native **Windows Reminders & Budget Cap Alerts** (notifies 2 days before bills/invoices are due, and when categories cross 80% / 100% cap)
- **WhatsApp-Style Google Drive Cloud Backup**: Dedicated Google OAuth desktop sign-in pushing & restoring SQLite vault snapshots directly from your personal `SpendTrace Backups` Google Drive folder, plus scheduled local backups (`1 / 7 / 14 / 30 days`) and typed **`SpendTrace`** reset confirmation.
- **Live In-App OTA Auto-Updater (Windows & Android)**:
  - Both Windows (`electron/ota.js`) and Android (`SpendTraceOtaPlugin.java`) check `updates/latest.json` automatically on launch and resume.
  - Clicking **Update & Restart** downloads `updates/bundle.json.gz` (~870 KB) with a real-time progress bar, extracts atomically, and hot-swaps the app in ~2 seconds with **zero installer or APK reinstall required**.
- **Sub-50ms Tab Switching Engine**:
  - Zero-unmount **Keep-Alive Tab Panels** with idle pre-warming of the Ledger view
  - GPU-optimized Liquid Glass (ambient glows baked into CSS `radial-gradient()` with zero stacked per-card `backdrop-filter` stalls)
  - `content-visibility: auto` virtualized `.m-row-card` ledger rows and memoized views

---

## Technical Specifications

| Layer | Specification |
| :--- | :--- |
| **Current Version** | `v0.00.14` (`package.json`: `0.0.14`) |
| **Frontend Framework** | Next.js `15.2+` (Static Export `out/`), React `19`, TypeScript `5.7`, Tailwind CSS `v4` |
| **UI & Charts** | Framer Motion `12`, Recharts `2.15`, Lucide React `0.475`, Custom Liquid Glass CSS Tokens |
| **Windows Runtime** | Electron `35` (`x64`), NSIS Installer + Portable EXE (`electron-builder 26`), Built-in `node:sqlite` (WAL mode) |
| **Android Runtime** | Capacitor `6.1` (`com.spendtrace.app`, `minSdk 22`, `compileSdk/targetSdk 34`), `@capacitor/camera`, `@capacitor/app`, `@capacitor/status-bar`, custom `SpendTraceOtaPlugin` |
| **On-Device Storage** | Windows: `%LOCALAPPDATA%\ActualRS\Tracker\data\tracker-v2.sqlite` &bull; Android: Native WebView IndexedDB + `localStorage` mirror |
| **Device Sync** | Built-in Node HTTP LAN Sync Server (`0.0.0.0:47821`), QR Pairing (`qrcode` + `jsqr`), 2-Way ID Merge, Session Token Auth |
| **OTA Update Pipeline** | `scripts/pack-ota.js` → Gzip Level-9 `updates/bundle.json.gz` + `updates/latest.json` (strictly excludes all secrets) |
| **AI & FX Integrations** | Google Gemini API (Multimodal Vision + Text with automatic model fallback) &bull; `open.er-api.com` Live FX |

---

## Project Structure

```text
SpendTrace/
├── app/
│   ├── globals.css              # Obsidian & Alabaster Liquid Glass tokens, floating mobile dock
│   ├── layout.tsx               # Viewport, themeColor & root shell
│   └── page.tsx                 # Keep-Alive Tab Orchestrator, Phone Link Gate, Modals & OTA hooks
├── components/
│   ├── DashboardView.tsx        # Hero KPIs, AI & Manual Quick Log, Spending Donut & Burn Pace
│   ├── TransactionsView.tsx     # Split Debits/Credits Ledger, virtualized rows & filter strips
│   ├── CollectionsView.tsx      # AI-tailored lifecycle collections & purchase sync
│   ├── AnalyticsView.tsx        # Charts, Category Caps, Daily Intensity Calendar, Goals & Bills
│   ├── HubView.tsx              # Pro Invoices, P&L & Tax, Multi-Wallets, Calculators & IOUs
│   ├── AiView.tsx               # SpendTrace AI live chat & plain-English quick log
│   ├── SettingsView.tsx         # General, Linked Devices, Presets, Categories, Backups, App Lock, Updates
│   ├── DesktopLinkGate.tsx      # Zovio-style Windows QR Pairing Gate
│   ├── QrScannerModal.tsx       # Live Camera QR Scanner + Manual Pairing Code modal
│   ├── ProFeatureModals.tsx     # Camera/Gallery AI Receipt Scanner & Smart CSV Importer
│   ├── MobileNav.tsx            # Floating Liquid Glass Capsule Bottom Dock + More Sheet
│   ├── Sidebar.tsx              # Desktop Liquid Glass navigation rail
│   ├── PinLockScreen.tsx        # Salted SHA-256 PIN unlock overlay
│   ├── CommandPalette.tsx       # Global Ctrl+K quick command launcher
│   ├── MonthPicker.tsx          # 12-Month visual calendar & YTD summary popover
│   ├── Modals.tsx               # Transaction, Collection, Goal, Subscription, Update modals
│   └── BrandLogos.tsx           # SpendTrace logo, glowing AI aura & StartupSplash
├── electron/
│   ├── main.js                  # Electron bootstrap, IPC router, PDF export & Windows alerts
│   ├── preload.js               # Secure contextBridge API (`window.spendtrace`)
│   ├── db.js                    # SQLite WAL engine (`node:sqlite`), presets, IOUs & PIN hashing
│   ├── lanSync.js               # Built-in LAN Wi-Fi QR Pairing & 2-Way Sync server
│   ├── ota.js                   # Live In-App OTA checker, downloader & atomic extractor
│   ├── ai.js                    # Gemini chat, magic parse, receipt vision & batch categorization
│   ├── csv.js                   # Smart bank/UPI CSV parser & exporter
│   ├── gdrive.js                # Google Drive REST API backup & restore
│   ├── googleAuth.js            # Standalone Google OAuth PKCE desktop flow
│   ├── reports.js               # Branded HTML/PDF monthly & annual executive report generator
│   └── oauth.example.json       # Template for local publisher credentials (real file is gitignored)
├── lib/
│   ├── api.ts                   # Unified platform router (Electron IPC ↔ Android mobileBridge)
│   ├── mobileBridge.ts          # Offline-first Android vault, native OTA & LAN Wi-Fi sync client
│   └── types.ts                 # Shared TypeScript models, currencies & formatters
├── mobile/
│   ├── capacitor.config.json    # Capacitor 6 offline bundle config (`webDir: "../out"`)
│   ├── package.json             # Android Capacitor plugins (`@capacitor/camera`, etc.)
│   └── android/                 # Native Android project + `SpendTraceOtaPlugin.java`
├── scripts/
│   └── pack-ota.js              # Packs `out/` + hot Electron modules into `updates/bundle.json.gz`
├── updates/
│   ├── latest.json              # Live OTA manifest (read by both Windows & Android)
│   └── bundle.json.gz           # Compressed OTA payload (zero secrets)
├── docs/ & website/             # GitHub Pages landing site, Privacy Policy & Terms of Service
└── build/                       # Windows NSIS installer script (`installer.nsh`)
```

---

## Development & Build Guide

### Prerequisites
- **Node.js 22+** (required for built-in `node:sqlite`)
- **JDK 17 or 21** + **Android SDK (API 34)** (for Android APK builds)

### 1. Run & Build for Windows Desktop

```powershell
# Install root dependencies
npm install

# Build Next.js static export (out/)
npm run build:web

# Launch SpendTrace Desktop in Electron
npm run electron

# Pack Live In-App OTA update (updates/bundle.json.gz + updates/latest.json)
npm run build:ota

# Build Windows NSIS Setup Installer + Portable EXE (outputs to dist/)
npm run dist:win
```

### 2. Build & Install on Android Phone (USB Debugging)

```powershell
# Build the shared responsive web bundle
npm run build:web

# Install Capacitor dependencies & sync web assets into Android
cd mobile
npm install
npx cap sync android

# Compile debug APK
cd android
.\gradlew.bat assembleDebug

# Install & launch directly on a USB-connected Android phone
adb install -r app\build\outputs\apk\debug\app-debug.apk
adb shell am start -n com.spendtrace.app/.MainActivity
```

---

## Security & Data Privacy

- **100% Local-First**: Your financial database stays on your own devices — never sold, never tracked, and never stored on third-party servers.
- **Zero Secrets in Repository**: Local OAuth/API credentials live exclusively in gitignored `electron/oauth.local.json` (see `electron/oauth.example.json` for format) and are strictly excluded from Git commits and OTA bundles.
- **Cryptographic PIN Lock**: App Lock PINs are stored as salted SHA-256 hashes (never plaintext).
- **Local Vault Locations**:
  - **Windows SQLite**: `%LOCALAPPDATA%\ActualRS\Tracker\data\tracker-v2.sqlite`
  - **Windows OTA Cache**: `%LOCALAPPDATA%\ActualRS\Tracker\ota\current`
  - **Android Vault & OTA**: App-private internal storage (`IndexedDB` + `filesDir/ota/current`)

---

<div align="center">
  <sub>Built with craft for speed, privacy, and everyday clarity — <strong>SpendTrace v0.00.14</strong></sub>
</div>
