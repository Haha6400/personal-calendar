import calendar
import uuid
from datetime import time

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import Category, Task, User
from ..schemas import BulkIn, BulkOut, TaskIn, TaskOut, TaskPatch
from ..security import current_user
from .categories import get_own_category

router = APIRouter(prefix="/tasks", tags=["tasks"])


def _invalid(msg: str) -> HTTPException:
    return HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, msg)


def weeks_in(year: int, month: int) -> int:
    """Rows of the month's calendar, weeks starting on Sunday."""
    first_weekday, days = calendar.monthrange(year, month)   # Monday = 0
    return -(-((first_weekday + 1) % 7 + days) // 7)


def _check_when(year: int, month: int | None, week: int | None, day: int | None,
                start: time | None, end: time | None) -> None:
    if month is None and (week is not None or day is not None):
        raise _invalid("Chọn tháng trước khi chọn tuần hoặc ngày")
    if week is not None and day is not None:
        raise _invalid("Một việc thuộc về một tuần hoặc một ngày, không phải cả hai")
    if week is not None and week > weeks_in(year, month):
        raise _invalid(f"Tháng {month}/{year} không có tuần {week}")
    if day is not None and day > calendar.monthrange(year, month)[1]:
        raise _invalid(f"Tháng {month}/{year} không có ngày {day}")
    _check_times(day, start, end)


def _check_times(day: int | None, start: time | None, end: time | None) -> None:
    if (start or end) and day is None:
        raise _invalid("Chọn ngày trước khi đặt giờ")
    if end and not start:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Cần có giờ bắt đầu")
    if start and end and end <= start:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Giờ kết thúc phải sau giờ bắt đầu")


@router.get("", response_model=list[TaskOut])
def list_tasks(
    year: int | None = None,
    month: int | None = Query(default=None, ge=1, le=12),
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    query = select(Task).where(Task.user_id == user.id)
    if year is not None:
        query = query.where(Task.year == year)
    if month is not None:
        query = query.where(Task.month == month)
    return db.scalars(query.order_by(Task.year, Task.month.nulls_first(), Task.week.nulls_first(), Task.day.nulls_first(), Task.start_time.nulls_first(), Task.created_at)).all()


def _clean_extras(fields: dict) -> dict:
    """Trims location and note; blank ones are stored as null."""
    for key in ("location", "note"):
        if key in fields:
            value = (fields[key] or "").strip()
            fields[key] = value or None
    return fields


@router.post("", response_model=TaskOut, status_code=status.HTTP_201_CREATED)
def create_task(body: TaskIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    _check_when(body.year, body.month, body.week, body.day, body.start_time, body.end_time)
    if body.category_id is not None:
        get_own_category(db, user, body.category_id)
    task = Task(user_id=user.id, **_clean_extras(body.model_dump()))
    task.done = task.status == "done"
    task.text = task.text.strip()
    db.add(task)
    db.commit()
    db.refresh(task)
    return task


@router.post("/bulk", response_model=BulkOut, status_code=status.HTTP_201_CREATED)
def create_tasks(body: BulkIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    """Creates several tasks at once (the import), with an optional new category for all of them:
    everything, or nothing when one task is invalid."""
    category = None
    if body.new_category is not None:
        last = db.scalar(select(func.max(Category.position)).where(Category.user_id == user.id))
        category = Category(user_id=user.id, name=body.new_category.name.strip(), color=body.new_category.color,
                            position=(last or 0) + 1)
        db.add(category)
        db.flush()   # gives it an id
    checked: set = set()
    tasks = []
    for i, item in enumerate(body.tasks, 1):
        try:
            _check_when(item.year, item.month, item.week, item.day, item.start_time, item.end_time)
        except HTTPException as e:
            raise _invalid(f"Việc thứ {i}: {e.detail}") from None
        if category is not None:
            item.category_id = category.id
        elif item.category_id is not None and item.category_id not in checked:
            get_own_category(db, user, item.category_id)
            checked.add(item.category_id)
        task = Task(user_id=user.id, **_clean_extras(item.model_dump()))
        task.done = task.status == "done"
        task.text = task.text.strip()
        tasks.append(task)
    db.add_all(tasks)
    db.commit()
    for task in tasks:
        db.refresh(task)
    if category is not None:
        db.refresh(category)
    return {"category": category, "tasks": tasks}


# Declared before "/{task_id}" so "completed" is not parsed as an id.
@router.delete("/completed")
def clear_completed(
    year: int,
    month: int = Query(ge=1, le=12),
    day: int | None = Query(default=None, ge=1, le=31),
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    """Deletes finished tasks of a month, or of one day when `day` is given."""
    query = delete(Task).where(Task.user_id == user.id, Task.year == year, Task.month == month, Task.done.is_(True))
    if day is not None:
        query = query.where(Task.day == day)
    result = db.execute(query)
    db.commit()
    return {"deleted": result.rowcount}


def _get_own_task(db: Session, user: User, task_id: uuid.UUID) -> Task:
    task = db.get(Task, task_id)
    if task is None or task.user_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Không tìm thấy công việc")
    return task


@router.patch("/{task_id}", response_model=TaskOut)
def update_task(
    task_id: uuid.UUID,
    body: TaskPatch,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    task = _get_own_task(db, user, task_id)
    changes = body.model_dump(exclude_unset=True)
    if "text" in changes:
        if changes["text"] is None:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Nội dung không được để trống")
        changes["text"] = changes["text"].strip()
    changes = _clean_extras(changes)
    if changes.get("done", True) is None:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "done phải là true hoặc false")
    if changes.get("status", "todo") is None:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "status không được để trống")
    # done and status stay in step: status wins when both are sent; unticking a done task makes it "todo"
    if "status" in changes:
        changes["done"] = changes["status"] == "done"
    elif "done" in changes:
        changes["status"] = "done" if changes["done"] else ("todo" if task.status == "done" else task.status)
    if changes.get("year", task.year) is None:
        raise _invalid("Năm không được để trống")
    when = {k: changes.get(k, getattr(task, k)) for k in ("year", "month", "week", "day", "start_time", "end_time")}
    # moving to a coarser period drops the finer parts: no month -> no week or day, a day -> no week,
    # no day -> no time
    if "month" in changes and when["month"] is None:
        when["week"] = when["day"] = None
    if "day" in changes and when["day"] is not None:
        when["week"] = None
    if "week" in changes and when["week"] is not None and "day" not in changes:
        when["day"] = None
    if when["day"] is None:
        when["start_time"] = when["end_time"] = None
    _check_when(**{"start" if k == "start_time" else "end" if k == "end_time" else k: v for k, v in when.items()})
    changes.update(when)
    if changes.get("category_id") is not None:
        get_own_category(db, user, changes["category_id"])
    # a new time: the task may be late again later
    if any(getattr(task, k) != v for k, v in when.items()):
        task.overdue_notified = False
        if task.status == "delayed" and "status" not in changes:
            changes["status"], changes["done"] = "todo", False   # rescheduled: no longer late
    for field, value in changes.items():
        setattr(task, field, value)
    db.commit()
    return task


@router.delete("/{task_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_task(task_id: uuid.UUID, user: User = Depends(current_user), db: Session = Depends(get_db)):
    db.delete(_get_own_task(db, user, task_id))
    db.commit()
