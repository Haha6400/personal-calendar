"""Notifications: tasks that went past their time without being finished become "delayed" and get one.

The page calls /sync with its local time on load and every minute; deadlines are in the user's local
time, which the server does not know."""

import uuid
from datetime import date, datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import delete, select, update
from sqlalchemy.orm import Session

from ..assistant_tools import period_of, when_text
from ..db import get_db
from ..models import Notification, Task, User
from ..schemas import NotificationOut, SyncIn, SyncOut
from ..security import current_user

router = APIRouter(prefix="/notifications", tags=["notifications"])

DEFAULT_LENGTH = timedelta(hours=1)   # a timed task without an end lasts an hour, as on the page


def deadline(t: Task) -> datetime:
    """When a task is late: the end of its time, or of the last day it covers (local, naive)."""
    last = period_of(t)[1]
    if t.start_time is not None:
        if t.end_time is not None:
            return datetime.combine(last, t.end_time)
        return datetime.combine(last, t.start_time) + DEFAULT_LENGTH
    return datetime.combine(last + timedelta(days=1), datetime.min.time())


def _listed(db: Session, user: User) -> list[Notification]:
    return db.scalars(select(Notification).where(Notification.user_id == user.id)
                      .order_by(Notification.day.desc(), Notification.created_at.desc())).all()


@router.post("/sync", response_model=SyncOut)
def sync(body: SyncIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    now = body.now.replace(tzinfo=None, second=0, microsecond=0)
    # local time is within a day of UTC (UTC-12 to UTC+14)
    utc = datetime.now(timezone.utc).replace(tzinfo=None)
    if abs(now - utc) > timedelta(hours=15):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Giờ của máy không hợp lệ")

    # only tasks that may have ended: their year has started
    candidates = db.scalars(select(Task).where(
        Task.user_id == user.id, Task.status.in_(("todo", "doing")),
        Task.overdue_notified.is_(False), Task.year <= now.year,
    )).all()
    late = [t for t in candidates if deadline(t) <= now]
    for t in late:
        t.status, t.done, t.overdue_notified = "delayed", False, True
        db.add(Notification(user_id=user.id, task_id=t.id, kind="overdue", text=t.text,
                            when_text=when_text(t), day=now.date()))
    if late:
        db.commit()
    return {"notifications": _listed(db, user), "tasks": late}


@router.get("", response_model=list[NotificationOut])
def list_notifications(user: User = Depends(current_user), db: Session = Depends(get_db)):
    return _listed(db, user)


@router.post("/seen", status_code=status.HTTP_204_NO_CONTENT)
def mark_seen(user: User = Depends(current_user), db: Session = Depends(get_db)):
    """Marks every notification as shown (the corner popup was displayed)."""
    db.execute(update(Notification).where(Notification.user_id == user.id, Notification.seen.is_(False))
               .values(seen=True))
    db.commit()


@router.delete("", status_code=status.HTTP_204_NO_CONTENT)
def clear(day: date | None = Query(default=None), user: User = Depends(current_user), db: Session = Depends(get_db)):
    """Deletes the notifications of one day, or all of them without `day`."""
    query = delete(Notification).where(Notification.user_id == user.id)
    if day is not None:
        query = query.where(Notification.day == day)
    db.execute(query)
    db.commit()


@router.delete("/{notification_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove(notification_id: uuid.UUID, user: User = Depends(current_user), db: Session = Depends(get_db)):
    note = db.get(Notification, notification_id)
    if note is None or note.user_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Không tìm thấy thông báo")
    db.delete(note)
    db.commit()
