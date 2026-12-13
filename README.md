# Romantic Friendship 3D Cube Birthday Card (`FEAT-002`)

A zero-passcode public photo preparation link for a non-developer friend and a zero-loading-screen Romantic Friendship Birthday Card featuring:
- **Auto-Starting Birthday Song + Subtle Spinning Vinyl Orb** (starts on envelope tap; no plain Play/Pause text button).
- **3D 4-Sided Rotating Photo Cube** (`2.5s` per turn + progress ring + manual arrows + mobile touch swipe).
- **Romantic Friendship Scrapbook Board with 4 Clear Main-Point Surprise Buttons:**
  1. **Point 01 — Open Your Friendship Letter:** Polaroid Photo + Melody + Line-by-Line Animated Scrollable Letter.
  2. **Point 02 — Our Melody & Glowing Words:** Memory Photo + Glowing Synced Song Lyrics.
  3. **Point 03 — Polaroid Memory Scrapbook:** Playful Tilted Polaroid Collage Wall of all chosen photos.
  4. **Point 04 — Make Your Birthday Wish:** Realistic Multi-Layer Frosted Birthday Cake + Candle Blow → Wish & Photo Reveal.

## 1. Run Locally on Your PC (No Passcode Needed)
```powershell
cd d:\agentic\birthday-card
node server.js
```
Open **http://localhost:3000** in Chrome, upload photos, customize the friendship letter & song, and click **Generate Her Birthday Card Link**!

## 2. Deploy Free on GitHub (`github.com/zizcoo`) & Vercel (`vercel.com/zizcoos-projects`)
1. Push `birthday-card/` as its own GitHub repository under **`https://github.com/zizcoo`**.
2. Open **`https://vercel.com/zizcoos-projects`** → click **Add New... → Project** → import your GitHub repository.
3. Click **Deploy** (zero environment variables needed to start).
4. In the deployed Vercel project dashboard, go to **Storage → Create Database / Store → Blob** (keep the default **Private** access mode) and connect it to the project — Vercel automatically adds `BLOB_READ_WRITE_TOKEN` and redeploys.
5. Copy your live Vercel URL (e.g., `https://your-project.vercel.app`) and send it straight to your friend so she can upload photos and generate the `/card/<id>` birthday link!

## 3. Run Tests & Keel Verification
From `d:\agentic`:
```powershell
node student-dashboard/dashboard.test.js
node birthday-card/tests/birthday-card.test.js
.keel\bin\keel.exe trace FEAT-002
.keel\bin\keel.exe check
```
