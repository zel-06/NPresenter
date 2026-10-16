# NPresenter

Worship lyrics presenter for **Northpraise · Called to Worship**, made by **NPmedia**.
It uses a Django REST API (with Channels WebSockets) for the backend and React (Vite) for the frontend.

© NPmedia. All rights reserved.

## First-time setup

```powershell
# backend
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
copy .env.example .env        # then set DJANGO_SECRET_KEY
.\.venv\Scripts\python.exe manage.py migrate
.\.venv\Scripts\python.exe manage.py seed_songs   # optional sample songs

# frontend
cd ..\frontend
npm install
```

After pulling an update, run `manage.py migrate` again so new tables (such as service setlists) are created.

To try things without touching the real library, point the backend at a copy with `DJANGO_DB_PATH` and
`DJANGO_MEDIA_ROOT`, and the frontend at that backend with `VITE_BACKEND` (for example `http://127.0.0.1:8100`).

## Run

```powershell
.\start.ps1
```

Or run each server in its own terminal:

```powershell
cd backend;  .\.venv\Scripts\python.exe manage.py runserver 8000
cd frontend; npm run dev
```

Open http://localhost:5173 for the operator screen. Click **Output**, drag that window to the projector or TV, and double-click it to go fullscreen.
The moon/sun button in the top bar switches between the light green theme and a dark theme for dim sound booths.

## Screens

| Screen | Address | What it is for |
| --- | --- | --- |
| Operator | `/` | Library, service plan, slides and live controls |
| Output | `/output` | What the congregation sees (projector / TV) |
| Stage | `/stage` | Confidence monitor for the worship team: current and next lyric plus a clock |
| Remote | `/remote` | Phone remote for changing slides |

## Service plan

Use the **Service** tab in the library to plan the songs for a service in order. Open a song and press
**Add to service**, then reorder with the arrows. While a song from the service is open, **Next song** (or the
**N** key) opens the next one.

## Logo and messages

- **Logo** (key **L**) shows the Northpraise church logo on the output, for before and after the service.
  The logo comes from `frontend/Official Logo.png`; resized copies live in `frontend/public/logo*.png`.
  To change the logo, replace those files with new ones of the same size and name.
- **Message** in the live panel puts any text on screen: announcements, scripture, a welcome. Press Enter to
  show it, Shift+Enter for a new line. The chips are one-click presets.
- **Background**: pick a preset, or the droplet swatch for your own colour. Choose Solid, Gradient or Glow,
  set the colours with the colour pickers (and the angle for gradients), or start from a preset such as
  *Logo green*. **Darken** puts a black layer over any background so white lyrics stay readable.
- **Pictures & videos**: press **Upload** (or drag files onto the box) to add your own background images and
  videos. There is no size limit: files are sent in pieces with a progress bar, and are kept in
  `backend/media/`. Click a picture to put it live. For videos you can pause, restart, loop, and turn the
  sound on (sound plays on the output window only; if the browser blocks it, click the output once).
  **Fill** covers the whole screen, **Fit** shows the whole picture.
- **Text**: pick a font from the list (Windows fonts, **All fonts on this PC** in Chrome/Edge, or
  **Upload font** for a .ttf/.otf/.woff/.woff2 file that then works on every screen and phone). Then set the
  weight, italic, uppercase, alignment, colour, effect (shadow, outline, glow), line gap, letter spacing and
  position. **Reset text style** goes back to the defaults.

## Phone remote

Click **Remote** in the operator screen and scan the QR code with a phone on the same Wi-Fi.

- **Slides**: tap Prev / Next, swipe the preview, or tap a slide in the list. **Prev song / Next song**
  step through the service plan.
- **Songs**: pick a song from the service plan (or switch to another service), or search **All songs**.

Choosing a song *loads* it with the screen cleared; tap Next or a slide to show the lyrics. The operator
screen follows along. The chosen service is shared by the operator and every phone.
If the phone cannot open the page, allow Node.js through Windows Firewall for private networks.

The live state lives on the Django server (Django Channels WebSockets), so the operator, the output
window, the stage display and every phone stay in sync.

## Songs from online

**Online** in the library searches [LRCLIB](https://lrclib.net), a free lyrics database. Choose a result, pick
the number of lines per slide, and click **Add to library**. Showing copyrighted songs in public usually
needs a licence such as CCLI.

## Backups

The download and upload buttons at the bottom of the library export the whole library to a JSON file and
import it again (on this or another computer). Songs already in the library (same title and artist) are skipped.

## Writing lyrics

```
[Verse 1]
First line
Second line

A blank line starts a new slide

[Chorus]
...
```

The song editor has buttons to insert section labels, **Split** long stanzas into slides of 1 to 4 lines,
and **Tidy** pasted lyrics. Press Ctrl+S to save.

## Keys

| Key | Action |
| --- | --- |
| → / Space / PageDown | Next slide |
| ← / PageUp | Previous slide |
| 1 – 9, 0 | Jump to slide 1 – 10 |
| Home | First slide |
| C / Esc | Clear text |
| B | Black screen (toggle) |
| L | Logo screen (toggle) |
| N | Open the next song in the service |
