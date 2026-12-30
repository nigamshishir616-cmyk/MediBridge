# MediBridge

A community medicine donation exchange for **unused, factory-sealed bulk-purchased medicines** with **6+ months of remaining validity**. Built as an installable Progressive Web App (PWA) with universal-format OCR box & prescription scanning, First Expire First Out (FEFO) priority dispensing, automated anomaly flagging, and real-time Firebase persistence.

> **Important clinical notice:** MediBridge is a coordination and demonstration platform. All donated medicines and prescription matches should be physically inspected and verified by a licensed pharmacist or clinician before dispensing. Organizations listed in the **Partners** tab are fictional demo placeholders.

---

## Features

- **Browse & FEFO Queue**
  - Automatic **First Expire First Out (FEFO)** ranking so eligible 6–11 month lots are prioritized ahead of longer-dated stock.
  - Fast-tap shelf-life filters (*All Valid*, *FEFO Priority*, *12+ Months*, *Flagged*) and color-coded category filters.
  - Live search across brand name, generic name, active salts, condition, lot number, and city, with grid and compact list views.
- **Scan/Donate (Universal-Format OCR)**
  - Accepts **JPG, PNG, WebP, HEIC/HEIF, AVIF, BMP, TIFF, GIF, ICO, and PDF** uploads (up to 20 MB), with magic-byte sniffing, ImageMagick server-side normalization, and client-side SVG rasterization.
  - Extracts brand name, generic name, active salts, strength, form, lot/batch number, expiry date (strictly distinguished from MFG date), confidence score, and unreadable fields via server-side Gemini OCR.
  - Enforces the 6+ month validity rule before publishing a lot.
- **Prescription Verification & Requests**
  - Recipients upload a prescription (photo or PDF) to request units from a lot; OCR verifies drug name, strength, and recency against the listing.
  - Authenticated donors can approve (atomic unit deduction in Firestore), complete handoff, or decline requests.
- **Anomaly Flagging**
  - Automatically flags duplicate lot numbers, suspicious expiry edits, near-expiry entries, controlled substances, and optional deep AI anomaly audits.
- **Partners (Demo Directory)**
  - Filterable showcase of 12 clearly labeled **fictional sample** hospitals, pharmacies, and medicine companies with search and a slide-over profile drawer (`.example` placeholder links and emails).
- **Safety Policy & Mobile PWA**
  - Clear 6+ month eligibility rules and storage checklist under **Safety**.
  - Installable PWA with responsive mobile floating bottom dock, offline indicator, and safe-area inset support.

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS 4, `lucide-react`, `vite-plugin-pwa`
- **Backend:** Express (`server.ts`, run via `tsx` in dev) with server-side `@google/genai` proxy routes
- **Persistence & Auth:** Firebase Firestore and Google Sign-In (`firebase` SDK + `firestore.rules`)
- **Media Processing:** Server-side magic-byte MIME detection + ImageMagick conversion for broad photo format support

---

## Getting Started

### Prerequisites

- **Node.js** 20+
- **ImageMagick** (`convert`) installed on the host for server-side conversion of `HEIC`, `AVIF`, `BMP`, `TIFF`, and `GIF` uploads
- A **Gemini API key**
- A **Firebase project** with Firestore and Google Authentication enabled

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment variables

Copy `.env.example` to `.env` and fill in your values (never commit real secrets):

```env
GEMINI_API_KEY="MY_GEMINI_API_KEY"
APP_URL="http://localhost:3000"
```

### 3. Configure Firebase

Ensure your Firebase configuration (`firebase-applet-config.json`) matches your project and deploy `firestore.rules` to your Firestore database.

### 4. Run locally

```bash
npm run dev
```

The app runs on `http://localhost:3000` (Express serves both the `/api/*` routes and Vite middleware in development).

---

## Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Start the Express + Vite development server on port `3000` |
| `npm run build` | Build the production frontend bundle into `dist/` |
| `npm run start` | Start the production server (`node server.ts`) |
| `npm run lint` | Run TypeScript type-checking (`tsc --noEmit`) |
| `npm run preview` | Preview the built Vite bundle locally |
| `npm run clean` | Remove build output (`dist`, `server.js`) |

---

## Server API Routes

All AI calls run server-side using `process.env.GEMINI_API_KEY` so no API keys are exposed to the browser:

- `POST /api/ai/scan-medicine` — Normalizes any supported image/PDF and extracts medicine metadata, lot number, and expiry date via OCR.
- `POST /api/ai/verify-prescription` — Extracts prescription details and checks match/recency against the selected medicine lot.
- `POST /api/ai/audit-anomaly` — Performs an AI safety & anomaly review for a listing or donation request.

---

## Project Structure

```text
├── public/                 # PWA manifest and app icons
├── src/
│   ├── components/         # Views (Browse, Donate, Requests, Partners, Guidelines) & UI chrome
│   ├── data/               # Starter seed data & fictional demo partner directory
│   ├── utils/              # Validity checks, FEFO & anomaly logic, Firestore helpers, image compression
│   ├── App.tsx             # Main app shell, auth state, and Firestore subscriptions
│   ├── firebase.ts         # Firebase initialization and Google auth helpers
│   ├── index.css           # Tailwind theme, pastel backdrop, and motion utilities
│   └── types.ts            # Shared TypeScript interfaces
├── server.ts               # Express server, media normalization, and Gemini API routes
├── firestore.rules         # Firestore security rules
├── firebase-blueprint.json # Firestore schema blueprint
├── .env.example            # Required environment variable placeholders
└── vite.config.ts          # Vite + React + Tailwind + PWA configuration
```

---

## License

Apache-2.0
