# RGB-Light 3D Cube Birthday Card & Manual Upload Studio (`FEAT-002`)

A public zero-passcode **Manual Section-by-Section Upload Studio** (`/`) and a zero-loading-screen **RGB-Light Birthday Card** (`/card/<id>`) tailored for **`Htet Su Yi (Sayichu)`** (`2026-12-16`):

- **Manual Section-by-Section Upload Studio (`/`, helper descriptions shown ONLY on the upload page):**
  - **4 RGB Light Background Themes** (`aurora`, `rose-sky`, `lavender`, `candy`) & editable 4 short button labels (`Letter`, `Song & Lyrics`, `Memories`, `Birthday Wish`).
  - **5 Manual Photo + Manual Caption Sections** (3D Rotating Cube, Memories Collage, Letter Photo, Song & Lyrics Photo, Birthday Cake Wish Photo — blank captions stay blank, never auto-filled).
  - **3 Separate Labeled Song Slots** (**Main Background Song**, **Letter Song**, and **Song & Lyrics Music**) with automatic track switching (pauses background music when opening Letter or Song & Lyrics, resumes background music on close).
  - **Stickers** (built-in SVG icons + custom `PNG`, `WebP`, `JPG`, or animated `GIF` sticker uploads).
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
