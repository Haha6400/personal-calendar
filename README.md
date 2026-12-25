# Calendar To-do

Year view of 12 months; click a month to plan its to-do list.

- `frontend/`: HTML/CSS/JS (no build step), served by the backend
- `backend/`: FastAPI + SQLAlchemy + PostgreSQL, email/password login with an HTTP-only session cookie

## Run locally

```bash
# 1. Postgres (needs Docker; on macOS with colima run `colima start` first)
docker compose up -d

# 2. Backend + frontend
cd backend
cp .env.example .env        # first time only
uv run uvicorn app.main:app --reload
```

Open http://localhost:8000. API docs: http://localhost:8000/docs.

Tables are created automatically on startup (new columns are added with `ALTER TABLE … IF NOT EXISTS` in `app/main.py`).

Views: Schedule (12 year cards), Year (12 month cards), Month (day grid; each day lists its tasks with their times, and a click opens that day on an hour grid in a popup). A task belongs to a whole year, month, week, day, or a time on a day. Shortcuts: `A` `Y` `M`, `←` `→` previous/next, `T` today, `N` new task, `E` export, `G` switch look (the ⌘ button lists them).

Two looks, switched with the palette button of the left rail and kept in the browser (`localStorage.look`): Xanh (`green`, default) and
`poster`. `frontend/style.css` is the shared base; `frontend/themes/green.css` and `poster.css` go on top of it, one at a time. The Year view has a
renderer per look in `app.js` (`cardMonth`, `posterMonth`); the month pictures are in `frontend/art.js`.

## API

| Method | Path | |
|---|---|---|
| POST | `/api/auth/register` | `{email, password}` (password ≥ 8 chars) |
| POST | `/api/auth/login` | `{email, password}` |
| POST | `/api/auth/logout` | |
| GET | `/api/auth/me` | current user |
| GET/POST | `/api/categories` | list / create `{name, color}` |
| PATCH/DELETE | `/api/categories/{id}` | delete moves its tasks to another category |
| GET | `/api/tasks?year=&month=` | filters optional |
| POST | `/api/tasks` | `{text, year, month?, week?, day?, start_time?, end_time?, category_id?, location?, note?, status?}` (no month = whole year; week = row 1-6 of the month calendar, Sunday first, or a day, not both; times as `HH:MM`, need a day; status: todo, doing, done, delayed) |
| POST | `/api/tasks/bulk` | `{tasks: [task body as above] (max 300), new_category?: {name, color}}` → `{category, tasks}`; all created or none; a new category is given to every task |
| PATCH/DELETE | `/api/tasks/{id}` | `{text?, done?, status?, year?, month?, week?, day?, start_time?, end_time?, category_id?, location?, note?}` (done and status stay in step) |
| DELETE | `/api/tasks/completed?year=&month=&day=` | clear finished tasks of a month (or one day) |
| POST | `/api/notifications/sync` | `{now}` (the browser's local time) → marks tasks past their time and not done as `delayed`, one notification each; → `{notifications, tasks}` (tasks that just changed) |
| GET | `/api/notifications` | newest day first |
| POST | `/api/notifications/seen` | all shown (the corner popup) |
| GET/POST | `/api/exports` | saved HTML plans / create `{kind: year\|month, ratio: 16:9\|3:4, year, month?, today, look?: green\|poster}` |
| GET | `/api/exports/{id}` | the saved page; `?download=true` = as a file |
| PATCH/DELETE | `/api/exports/{id}` | `{task_id, done}` ticks a box in the saved page / delete |
| DELETE | `/api/notifications?day=YYYY-MM-DD` / `/api/notifications/{id}` | one day's (all without `day`) / one |

## Deploy (Render + Neon)

The app runs as one Docker container (`Dockerfile`): FastAPI serves the API and the frontend. Tables are created
on first start.

1. **Database (Neon):** at https://neon.tech create a project, then copy its connection string
   (`postgresql://user:password@ep-….neon.tech/neondb?sslmode=require`). Any `postgres://` / `postgresql://`
   URL works; the app switches it to the psycopg driver.
2. **Web service (Render):** at https://render.com > New > Blueprint, connect this GitHub repo. Render reads
   `render.yaml` and asks for:
   - `DATABASE_URL`: the Neon connection string
   - `GEMINI_API_KEY`: the Gemini key (chat and import)
3. Deploy. The app is at `https://personal-calendar-….onrender.com`; every push to `main` redeploys.

The free Render plan sleeps after 15 minutes without traffic: the first visit after that takes ~1 minute.

## Production notes

- Serve over HTTPS and set `COOKIE_SECURE=true`.
- Change the Postgres password in `docker-compose.yml` and `DATABASE_URL`.
- Add rate limiting on `/api/auth/login` before exposing it publicly.

## AI chat

The chat that the ✦ button of the left rail (key `I`) shows in place of the Todos cards answers questions about the user's own schedule with Gemini.
Set `GEMINI_API_KEY` in `backend/.env` (optional: `GEMINI_MODEL`, `GEMINI_FALLBACK_MODEL`). The model looks
tasks up (and adds them) through tools bound to the logged-in user (`backend/app/assistant_tools.py`):
`list_tasks`, `task_stats`, `search_tasks`, and `create_tasks` / `update_tasks` / `delete_tasks` (the changes the user asks for; the page gets them as `created` / `updated` / `deleted` events and can undo them). `POST /api/chat` `{messages: [{role, text}], today?, now?}`
streams server-sent events: `text`, `tool`, `created`, `updated` (with `before`), `deleted`, `error`, `done`.

## Import

The "Import" button reads a trip plan from a spreadsheet. `POST /api/import/parse` (multipart: `file` .xlsx/.csv
≤ 5 MB, or `url` of a Google Sheet shared by link; `today?`) turns the sheet into text and asks Gemini for
`{trip, category, items: [{name, date, start, end, location, cost, note}], skipped, truncated}` (category: a name Gemini makes from the file / tab names). Nothing is saved: the page
shows the items for review, then creates the chosen ones with `POST /api/tasks/bulk`.

## Export

The "Export" button saves a Year or Month plan as PDF, PNG or HTML, 16:9 or 3:4.

- PDF and PNG are made in the browser (`frontend/export.js`): the page is drawn on a canvas, and the PDF holds that
  picture. No server call.
- HTML pages are written by the server (`backend/app/export_html.py`) and kept in the `html_exports` table. A click on
  a tick box of the opened page updates the stored HTML, not the task itself. A downloaded copy has no login, so it
  keeps its ticks in the browser (localStorage).
- Exports follow the look in use. Poster pages add the month pictures of `frontend/art.js`: `export.js` draws them on the
  canvas, and `export_html.py` copies the script into the page. In PDF and PNG, tasks come before pictures when room is short.
