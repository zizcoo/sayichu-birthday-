# RGB-Light 3D Cube Birthday Card & Manual Upload Studio (`FEAT-002`)

A public zero-passcode **Manual Section-by-Section Upload Studio** (`/`) and a zero-loading-screen **RGB-Light Birthday Card** (`/card/<id>`) tailored for **`Htet Su Yi (Sayichu)`** (`2026-12-16`):

- **Manual Section-by-Section Upload Studio (`/`, animated visual example cards + helper descriptions shown ONLY on the upload page):**
  - **5 Vibrant RGB Background Themes** (`neon-rgb`, `aurora`, `rose-sky`, `lavender`, `candy`) & **4 Colorful RGB-Gradient Buttons** (`Letter`, `Memory & Photo`, `Memories`, `Birthday Wish`).
  - **5 Manual Photo + Manual Caption Sections** (3D Cube & Scroll-Down Story Photos, Memories Collage, Letter Photo, Memory & Photo Story pictures + sayings, Birthday Cake Wish Photo — blank captions stay blank, never auto-filled).
  - **3 Separate Labeled Song Slots** (**Main Background Song**, **Letter Song**, and **Memory & Photo Music**) with automatic track switching.
  - **Glossy 3D Floating RGB Balloons & Universal Stickers** (continuous colorful floating balloons, card balloon bouquets, built-in icons, and custom `.tgs` Telegram Lottie, `.webm`/`.mp4` video stickers, `.apng`, `.gif`, `.webp`, `.png`, `.jpg`, `.avif`, `.bmp`, `.ico`, `.svg`, and Lottie `.json` uploads up to 6 MB).
  - **1-Month Automatic Expiration**: Every generated `/card/<id>` link and its attached media stay active for **1 month (30 days)** and automatically expire afterward (`410 Card Link Expired`).
- **PIN-Protected Privacy-Safe Card Manager (`/manage`, `FEAT-003`):**
  - Owner-only console at `/manage` (set your personal hashed Admin PIN on first visit; zero passwords hardcoded in Git).
  - Lists saved cards showing **only** Recipient Name, Created Date, Expiry Date, and Status — hiding all private photos, letters, memory notes, songs, stickers, and `/card/<id>` links — with manual per-card **Delete** and **Delete All Cards**.
- **Zero-Spoiler Birthday Card (`/card/<id>`):**
  - Envelope shows **`For Htet Su Yi (Sayichu)`**, `2026-12-16`, and **`Open`** only.
  - **Camera Viewfinder Frame** (`● REC`, corner focus brackets, `ISO 400 · F/2.8`, battery bar, `2026.12.16` timestamp) around the **3D 4-Sided Rotating Cube** (`2.5s` per turn + swipe) and surprise photos.
  - Tasteful floating glassmorphic side accents & stickers framing left/right desktop margins.

## 1. Run Locally on Your PC
```powershell
cd d:\agentic\birthday-card
$env:PORT = '3001'; node server.js
```
Open **http://localhost:3001** in Chrome or Edge to use the Upload Studio and preview generated `/card/<id>` links.

## 2. Deploy Free on GitHub (`github.com/zizcoo`) & Vercel (`vercel.com/zizcoos-projects`)
1. Push `birthday-card/` as its own GitHub repository under **`https://github.com/zizcoo`**.
2. Open **`https://vercel.com/zizcoos-projects`** → click **Add New... → Project** → import your GitHub repository → **Deploy**.
3. In Vercel project settings, open **Storage → Create Database / Store → Blob** (Private access mode) and connect it to the project so `BLOB_READ_WRITE_TOKEN` is added automatically.

## 3. Run Tests & Keel Verification
From `d:\agentic`:
```powershell
node student-dashboard/dashboard.test.js
node birthday-card/tests/birthday-card.test.js
.keel\bin\keel.exe trace FEAT-002
.keel\bin\keel.exe check
```
