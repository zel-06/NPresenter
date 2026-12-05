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

The library is kept in `backend/db.sqlite3` unless `DATABASE_URL` is set. To use Supabase Postgres instead (as
on Render), set `DATABASE_URL` to the project's **transaction pooler** connection string (port 6543).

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

## Vercel

Import the repository as one Vercel project with its Root Directory set to the directory containing
`vercel.json`. Run `vercel dev --local` there to exercise both services together.
Vite serves the operator, output, stage and remote screens. Django serves `/api/`, `/ws/live/`,
`/media/`, `/admin/` and `/static/`. The browser uses the project domain for the API and WebSocket.
Leave `VITE_API_URL` unset. No service bindings are needed.

Set `DJANGO_SECRET_KEY` and `DATABASE_URL` in the Vercel environment for each deployment target.
Run `python manage.py migrate` from `backend/` against the corresponding database before first use.
For a custom domain, add its hostname to `DJANGO_ALLOWED_HOSTS`. Configure the existing Supabase
Storage variables from `backend/.env.example` to serve previously stored backgrounds and fonts.

The library API and live controls allow unauthenticated writes. Public access to the deployment
therefore allows visitors to change the library and projected content. Live presentation state
is shared in PostgreSQL. Committed changes are pushed to all connected screens using PostgreSQL
notifications. Live workers reuse a small connection pool. Next, Prev and taps within the loaded
song commit the slide change and publish it in one database statement. With a Supabase shared pooler,
the listener automatically uses session port 5432.
Vercel runs the backend in Tokyo (`hnd1`) to match this project's Supabase region.
If your database uses another transaction pooler, set `DJANGO_LIVE_NOTIFY_DATABASE_URL` to the
direct or session-mode URL for the same database. Screens also resync to recover missed updates.
Run migrations before deploying an update that adds a table, and use
separate databases for deployment environments that should run separate presentations. On other
hosts running multiple Django workers, set `DJANGO_SHARED_LIVE_STATE=1` with PostgreSQL.

Uploads stage chunks on local disk, and an 8 MiB chunk exceeds Vercel's default 4.5 MB request
limit. New media uploads remain unreliable on this deployment.

## Screens

| Screen | Address | What it is for |
| --- | --- | --- |
| Operator | `/` | Library, service plan, slides and live controls |
| Output | `/output` | What the congregation sees (projector / TV) |
| Stage | `/stage` | Confidence monitor for the worship team: current and next lyric plus a clock |
| Remote | `/remote` | Phone remote: slides, screen buttons, songs and scripture |

## Service plan

Use the **Service** tab in the library to plan the songs for a service in order. Press **Add song** to choose
from the library: tap a song to add it, or tick several and press **Add N songs**. Songs already in the service
have a check mark. You can also open a song and press **Add to service**. Reorder with the arrows. While a song
from the service is open, **Next item** (or the **N** key) opens the next entry.

### Saved scripture and speaker key points

In **Saved**, choose **Scripture** or **Key points** and create an entry. For scripture, type the reference and
paste the verses. For a speaker, give the notes a title and enter one point per line. The editor previews the
slides, and long text splits automatically. Save the entry, then tap a slide to show it or use **Add to service**
to place a copy in a service plan.

From **Service**, choose **Scripture** or **Key points** to prepare slides for the current service. **Save to Saved**
keeps a reusable copy. Saved entries and service copies can be edited independently. Saving a song or its design
keeps the current tab selected.

## Logo and messages

- **Logo** (key **L**) shows the Northpraise church logo on the output, for before and after the service.
  The logo comes from `frontend/Official Logo.png`; resized copies live in `frontend/public/logo*.png`.
  To change the logo, replace those files with new ones of the same size and name.
- **Message** in the live panel puts any text on screen: announcements, scripture, a welcome. Press Enter to
  show it, Shift+Enter for a new line. The chips are one-click presets.
- **Background**: pick a preset, or the droplet swatch for your own colour. Choose Solid, Gradient or Glow,
  set the colours with the colour pickers (and the angle for gradients), or start from a preset such as
  *Logo green*. **Darken** puts a black layer over any background so white lyrics stay readable.
- **Song look**: **Save to song** saves the whole look to a song: the background colour or gradient, the
  picture or video (with Fill/Fit, loop, sound and Darken), and the text style (font, size, weight, italic,
  capitals, colour, alignment, effect, spacing and position). Press **Update** after a change, or **Forget** to
  remove it. It works on the live song, or on the open song when nothing is live. When that song goes on screen,
  its look comes back by itself. Slide thumbnails and *Up next* show each song with its saved look.
- **Pictures & videos**: press **Upload** (or drag files onto the box) to add your own background images and
  videos. Each file can be at most **50 MB** (Supabase's free plan); larger files are not accepted and are not
  uploaded, so export background videos at 720p or as shorter loops. Files are sent in pieces with a progress
  bar. With Supabase Storage set up (as on Render) they go to the `media` bucket; otherwise they are kept in
  `backend/media/`. On Render, uploads are refused until Supabase Storage is set up, because Render's own disk is
  wiped on every restart. Click a picture to put it live. For videos you can pause, restart, loop, and turn the
  sound on (sound plays on the output window only; if the browser blocks it, click the output once).
  **Fill** covers the whole screen, **Fit** shows the whole picture.
- **Text**: pick a font from the list (Windows fonts, **All fonts on this PC** in Chrome/Edge, or
  **Upload font** for a .ttf/.otf/.woff/.woff2 file that then works on every screen and phone). Then set the
  weight, italic, uppercase, alignment, colour, effect (shadow, outline, glow), line gap, letter spacing and
  position. **Reset text style** goes back to the defaults.

## Phone remote

Click **Remote** in the operator screen and scan the QR code with a phone on the same Wi-Fi.

- **Screen buttons**: the bar under the header has a clock and **Clear**, **Black** and **Logo**, the same as
  on the operator screen. Pressing Black or Logo again turns it off.
- **Slides**: tap a slide card or use Prev / Next. **Prev item / Next item**
  step through the service plan.
- **Songs**: pick a song, scripture, or key points from the service plan (or switch to another service), or search
  **All songs**. In the service plan, **+ Song** opens the library to add songs (tick several to add them
  together). **Scripture** and **Key points** open their slide editors. In All songs, **+** on a row adds that song to the service, and
  **New** writes a new song and adds it to the library and the service.

Choosing a song *loads* it with the screen cleared; tap Next or a slide to show the lyrics. The operator
screen follows along. The chosen service is shared by the operator and every phone.
If the phone cannot open the page, allow Node.js through Windows Firewall for private networks.

The live state lives on the Django server (Django Channels WebSockets), so the operator, the output
window, the stage display and every phone stay in sync.

## Confirmations

Anything that is hard to undo asks first in a pop-up: deleting a song or service, removing a service item,
closing the song or scripture editor with unsaved changes, importing a library, resetting the text style,
and saving or forgetting a song look. The phone remote doesn't ask: every button acts straight away (only
closing the song or scripture editor with unsaved typing asks first). Small notices (such as *Added to the service*) appear at the bottom for a
few seconds.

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
