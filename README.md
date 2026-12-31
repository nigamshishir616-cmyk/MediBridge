# MediBridge

A community medicine donation exchange for **unused, factory-sealed bulk-purchased medicines** with **6+ months of remaining validity**. Built as a **100% free, standalone** Progressive Web App (PWA) with on-device OCR box & prescription scanning (`tesseract.js`), First Expire First Out (FEFO) priority dispensing, rule-based anomaly flagging, and local browser persistence (`localStorage`).
Medicines can be donated and then dispensed to the needy for Free. People will receive the donated medicines absolutely free of cost. this will also cut down the cost of manufacturing vast amounts of medicines which would otherwise go into waste.

---

## Zero Cost & Zero Cloud Setup

MediBridge has **no backend server, no Firebase, no Google Cloud services, no API keys, and no billing account requirements**:

- **Storage & Profile:** Saved locally in the browser (`localStorage`). Note that data stays on each device and is not synced across users.
- **Box & Prescription OCR:** Runs directly in the browser via open-source `tesseract.js`.
- **Safety & Anomaly Audits:** Instant deterministic rule-based checks in the browser.

---

## Features

- **Browse & FEFO Queue**
  - Automatic **First Expire First Out (FEFO)** ranking so eligible 6–11 month lots are prioritized ahead of longer-dated stock.
  - Fast-tap shelf-life filters (*All Valid*, *FEFO Priority*, *12+ Months*, *Flagged*) and color-coded category filters.
  - Live search across brand name, generic name, active salts, condition, lot number, and city, with grid and compact list views.
- **Scan/Donate (Free On-Device OCR)**
  - Scans JPG, PNG, and WebP photos directly in the browser using `tesseract.js` WebAssembly OCR.
  - Extracts expiry date (distinguishing `EXP`/`USE BY` from `MFG`/`MFD`), lot/batch number, strength, form, storage condition, and common active salts.
  - Enforces the 6+ month validity rule before publishing a lot.
- **Prescription Check & Requests**
  - Upload a prescription photo to check medicine name, strength, date recency, and prescriber cues locally in the browser.
  - Approve requests (automatically deducts units), complete handoff, or decline requests.
- **Anomaly Flagging & Rule-Based Audit**
  - Automatically flags duplicate lot numbers, suspicious expiry edits, near-expiry entries, controlled-substance keywords, and unusual volumes with instant rule-based audit summaries.
- **Partners (Demo Directory)**
  - Filterable showcase of 12 clearly labeled **fictional sample** hospitals, pharmacies, and medicine companies with search and a slide-over profile drawer.
- **Safety Policy & Mobile PWA**
  - Clear 6+ month eligibility rules and storage checklist under **Safety**.
  - Installable PWA with responsive mobile floating bottom dock, offline indicator, and safe-area inset support.

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS 4, `lucide-react`, `vite-plugin-pwa`
- **On-Device OCR:** `tesseract.js` (runs completely in the browser)
- **Persistence:** Browser `localStorage`

---

## Getting Started

```bash
npm install
npm run dev
```

The app runs on `http://localhost:3000`. No accounts, environment variables, or API keys are needed.

### Free Hosting Options (No Credit Card Required)

Run `npm run build` to produce the static `dist/` folder, then deploy it for free on:
- **GitHub Pages**
- **Netlify**
- **Vercel**
- **Cloudflare Pages**

---

## Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Start the Vite development server on port `3000` |
| `npm run build` | Build the static production bundle into `dist/` |
| `npm run start` | Preview the built static app on port `3000` |
| `npm run lint` | Run TypeScript type-checking (`tsc --noEmit`) |
| `npm run preview` | Preview the built Vite bundle locally |
| `npm run clean` | Remove build output (`dist`) |

---

## License

Apache-2.0
