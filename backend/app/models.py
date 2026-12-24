import uuid
from datetime import date, datetime, time

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    Time,
    Uuid,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(320), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class UserSession(Base):
    """A login session. Only the SHA-256 of the cookie token is stored."""

    __tablename__ = "sessions"

    token_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))

    user: Mapped[User] = relationship()


class Category(Base):
    __tablename__ = "categories"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(50))
    color: Mapped[str] = mapped_column(String(7))
    visible: Mapped[bool] = mapped_column(Boolean, default=True)
    position: Mapped[int] = mapped_column(Integer, default=0)


class Task(Base):
    __tablename__ = "tasks"
    __table_args__ = (
        Index("ix_tasks_user_year_month", "user_id", "year", "month"),
        CheckConstraint("month BETWEEN 1 AND 12", name="ck_tasks_month"),
        CheckConstraint("day IS NULL OR day BETWEEN 1 AND 31", name="ck_tasks_day"),
        CheckConstraint("week IS NULL OR week BETWEEN 1 AND 6", name="ck_tasks_week"),
        # a week or a day needs a month; a task is set on a week or on a day, not both
        CheckConstraint("month IS NOT NULL OR (week IS NULL AND day IS NULL)", name="ck_tasks_month_needed"),
        CheckConstraint("week IS NULL OR day IS NULL", name="ck_tasks_week_or_day"),
        CheckConstraint("status IN ('todo', 'doing', 'done', 'delayed')", name="ck_tasks_status"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    category_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("categories.id", ondelete="SET NULL"), nullable=True
    )
    year: Mapped[int] = mapped_column(Integer)
    # How precise a task is: year only = whole year; + month = whole month; + week = whole week
    # (week = row of the month's Sunday-first calendar, 1-6); + day = whole day; + start_time = timed.
    month: Mapped[int | None] = mapped_column(Integer, nullable=True)  # 1-12, null = whole year
    week: Mapped[int | None] = mapped_column(Integer, nullable=True)
    day: Mapped[int | None] = mapped_column(Integer, nullable=True)
    start_time: Mapped[time | None] = mapped_column(Time, nullable=True)  # null = no set time
    end_time: Mapped[time | None] = mapped_column(Time, nullable=True)
    text: Mapped[str] = mapped_column(String(500))
    location: Mapped[str | None] = mapped_column(String(200), nullable=True)
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
    done: Mapped[bool] = mapped_column(Boolean, default=False)  # kept in step with status == "done"
    # todo | doing (in progress) | done | delayed
    status: Mapped[str] = mapped_column(String(16), default="todo", server_default="todo")
    # set once the task was found past its time and not done (it became "delayed" and a notification was made);
    # cleared when its time changes, so a rescheduled task can be flagged again
    overdue_notified: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Notification(Base):
    """A message for the user, e.g. a task that went past its time. Grouped by `day`, the user's local date
    when it was made."""

    __tablename__ = "notifications"
    __table_args__ = (Index("ix_notifications_user_day", "user_id", "day"),)

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    task_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("tasks.id", ondelete="SET NULL"), nullable=True)
    kind: Mapped[str] = mapped_column(String(16), default="overdue")
    text: Mapped[str] = mapped_column(String(500))        # the task's name when it was made
    when_text: Mapped[str] = mapped_column(String(120))   # the task's time, e.g. "Thứ Năm, 10/12/2026 · 15:00"
    day: Mapped[date] = mapped_column(Date)
    seen: Mapped[bool] = mapped_column(Boolean, default=False)   # shown in the corner popup
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class HtmlExport(Base):
    """A plan saved as an HTML page. `html` is the whole page, tick boxes included: a click on one rewrites it."""

    __tablename__ = "html_exports"
    __table_args__ = (
        Index("ix_html_exports_user_created", "user_id", "created_at"),
        CheckConstraint("(kind = 'year' AND month IS NULL) OR (kind = 'month' AND month BETWEEN 1 AND 12)",
                        name="ck_html_exports_period"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    kind: Mapped[str] = mapped_column(String(8))    # year | month
    ratio: Mapped[str] = mapped_column(String(8))   # 16:9 | 3:4
    year: Mapped[int] = mapped_column(Integer)
    month: Mapped[int | None] = mapped_column(Integer, nullable=True)
    html: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
