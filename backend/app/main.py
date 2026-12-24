from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles
from sqlalchemy import text

from . import models  # noqa: F401  (registers tables on Base.metadata)
from .db import Base, engine
from .routers import auth, categories, chat, exports, imports, notifications, tasks

FRONTEND_DIR = Path(__file__).resolve().parents[2] / "frontend"


@asynccontextmanager
async def lifespan(_: FastAPI):
    # Creates missing tables on startup. Switch to Alembic once the schema needs migrations.
    Base.metadata.create_all(engine)
    # create_all never alters existing tables; add columns introduced after the first release.
    with engine.begin() as conn:
        conn.execute(text(
            "ALTER TABLE tasks ADD COLUMN IF NOT EXISTS start_time TIME, "
            "ADD COLUMN IF NOT EXISTS end_time TIME, "
            "ADD COLUMN IF NOT EXISTS location VARCHAR(200), "
            "ADD COLUMN IF NOT EXISTS note TEXT, "
            "ADD COLUMN IF NOT EXISTS status VARCHAR(16) NOT NULL DEFAULT 'todo', "
            "ADD COLUMN IF NOT EXISTS week INTEGER, "
            "ADD COLUMN IF NOT EXISTS overdue_notified BOOLEAN NOT NULL DEFAULT false, "
            "ALTER COLUMN month DROP NOT NULL"
        ))
        # checks added with the week column and whole-year tasks (no month)
        for name, check in (
            ("ck_tasks_week", "week IS NULL OR week BETWEEN 1 AND 6"),
            ("ck_tasks_month_needed", "month IS NOT NULL OR (week IS NULL AND day IS NULL)"),
            ("ck_tasks_week_or_day", "week IS NULL OR day IS NULL"),
        ):
            conn.execute(text(f"ALTER TABLE tasks DROP CONSTRAINT IF EXISTS {name}"))
            conn.execute(text(f"ALTER TABLE tasks ADD CONSTRAINT {name} CHECK ({check})"))
        # tasks finished before status existed
        conn.execute(text("UPDATE tasks SET status = 'done' WHERE done AND status <> 'done'"))
    yield


app = FastAPI(title="Calendar To-do", lifespan=lifespan)

for router in (auth.router, categories.router, tasks.router, chat.router, imports.router, notifications.router,
               exports.router):
    app.include_router(router, prefix="/api")



class FrontendFiles(StaticFiles):
    """The frontend, revalidated on every load: index.html, app.js and style.css change together, and a
    browser mixing a cached old copy of one with a new copy of another breaks the page."""

    def file_response(self, *args, **kwargs):
        response = super().file_response(*args, **kwargs)
        response.headers["Cache-Control"] = "no-cache"
        return response


# Serves the frontend on the same origin, so the session cookie just works.
app.mount("/", FrontendFiles(directory=FRONTEND_DIR, html=True), name="frontend")
