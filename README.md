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

Views: Schedule (12 year cards), Year (12 month cards), Month (day grid), Week and Day (hour grid). A task belongs to a whole year, month, week, day, or a time on a day. Shortcuts: `A` `Y` `M` `W` `D`, `←` `→` previous/next, `T` today, `N` new task (the ⌘ button lists them).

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
| PATCH/DELETE | `/api/tasks/{id}` | `{text?, done?, status?, year?, month?, week?, day?, start_time?, end_time?, category_id?, location?, note?}` (done and status stay in step) |
| DELETE | `/api/tasks/completed?year=&month=&day=` | clear finished tasks of a month (or one day) |

## Production notes

- Serve over HTTPS and set `COOKIE_SECURE=true`.
- Change the Postgres password in `docker-compose.yml` and `DATABASE_URL`.
- Add rate limiting on `/api/auth/login` before exposing it publicly.
