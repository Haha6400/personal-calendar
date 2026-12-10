"""Tools the chat assistant can call: look up the user's schedule, and add, change or delete the tasks the
user asks for.

Every tool is bound to one user id by the server; the model never chooses whose data it reads or writes.
"""

import calendar
import re
import unicodedata
import uuid
from collections import Counter
from datetime import date, time, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from .models import Category, Task
from .schemas import TaskOut

STATUS_VI = {"todo": "Cần làm", "doing": "Đang làm", "done": "Hoàn thành", "delayed": "Trễ hạn"}
WEEKDAY_VI = ["Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy", "Chủ nhật"]   # date.weekday()
LEVELS = ("year", "month", "week", "day")
MAX_RESULTS = 150
MAX_CREATE = 20            # per call
MAX_CREATE_PER_TURN = 40   # per question
MAX_CHANGE = 20            # tasks changed or deleted per call
MAX_DELETE_PER_TURN = 30


# ---------- When a task happens ----------
def month_week_start(year: int, month: int, week: int) -> date:
    """First day (a Sunday) of row `week` of the month's Sunday-first calendar."""
    first = date(year, month, 1)
    return first - timedelta(days=(first.weekday() + 1) % 7) + timedelta(weeks=week - 1)


def level_of(t: Task) -> str:
    if t.month is None:
        return "year"
    if t.day is not None:
        return "day"
    return "week" if t.week is not None else "month"


def period_of(t: Task) -> tuple[date, date]:
    """First and last day a task covers."""
    lv = level_of(t)
    if lv == "year":
        return date(t.year, 1, 1), date(t.year, 12, 31)
    if lv == "month":
        return date(t.year, t.month, 1), date(t.year, t.month, calendar.monthrange(t.year, t.month)[1])
    if lv == "week":
        start = month_week_start(t.year, t.month, t.week)
        return start, start + timedelta(days=6)
    d = date(t.year, t.month, t.day)
    return d, d


def _clock(t) -> str:
    return f"{t.hour}:{t.minute:02d}"


def when_text(t: Task) -> str:
    lv = level_of(t)
    if lv == "year":
        return f"Cả năm {t.year}"
    if lv == "month":
        return f"Cả tháng {t.month}/{t.year}"
    a, b = period_of(t)
    if lv == "week":
        return f"Cả tuần {a.day}/{a.month}/{a.year} – {b.day}/{b.month}/{b.year}"
    text = f"{WEEKDAY_VI[a.weekday()]}, {a.day}/{a.month}/{a.year}"
    if t.start_time is None:
        return text + " · Cả ngày"
    return text + f" · {_clock(t.start_time)}" + (f" – {_clock(t.end_time)}" if t.end_time else "")


def task_json(t: Task, cats: dict) -> dict:
    a, b = period_of(t)
    out = {
        "id": str(t.id),
        "name": t.text,
        "when": when_text(t),
        "level": level_of(t),
        "from": a.isoformat(),
        "to": b.isoformat(),
        "status": STATUS_VI.get(t.status, t.status),
        "category": cats.get(t.category_id, "Không có"),
    }
    if t.location:
        out["location"] = t.location
    if t.note:
        out["note"] = t.note[:1000]
    return out


def _sort_key(t: Task):
    a, _ = period_of(t)
    return (a, LEVELS.index(level_of(t)), t.start_time is not None, t.start_time or time(0), t.created_at)


# ---------- Tools ----------
class ScheduleTools:
    def __init__(self, db: Session, user_id: int):
        self.db = db
        self.user_id = user_id
        self._cats: dict[uuid.UUID, str] | None = None
        self.created: list[Task] = []   # added during this question, for the page to show
        self.updated: list[Task] = []
        self.deleted: list[dict] = []   # TaskOut of each deleted task
        self.events: list[dict] = []    # "created" / "updated" / "deleted", sent to the page as they happen

    @property
    def cats(self) -> dict[uuid.UUID, str]:
        if self._cats is None:
            rows = self.db.execute(select(Category.id, Category.name).where(Category.user_id == self.user_id))
            self._cats = {cid: name for cid, name in rows}
        return self._cats

    def _tasks(self, from_year: int | None = None, to_year: int | None = None) -> list[Task]:
        q = select(Task).where(Task.user_id == self.user_id)
        if from_year is not None:
            q = q.where(Task.year >= from_year - 1, Task.year <= to_year + 1)   # weeks spill into next/prev year
        return list(self.db.scalars(q))

    def _filter(self, tasks, status=None, category=None, level=None):
        if status:
            tasks = [t for t in tasks if t.status == status]
        if level:
            tasks = [t for t in tasks if level_of(t) == level]
        if category:
            want = _fold(category)
            tasks = [t for t in tasks if want in _fold(self.cats.get(t.category_id, ""))]
        return tasks

    def _in_range(self, from_date: str, to_date: str) -> list[Task]:
        a, b = date.fromisoformat(from_date), date.fromisoformat(to_date)
        if b < a:
            a, b = b, a
        return [t for t in self._tasks(a.year, b.year) if _overlaps(period_of(t), (a, b))]

    def list_tasks(self, from_date: str, to_date: str, status: str | None = None,
                   category: str | None = None, level: str | None = None) -> dict:
        tasks = sorted(self._filter(self._in_range(from_date, to_date), status, category, level), key=_sort_key)
        return {
            "count": len(tasks),
            "tasks": [task_json(t, self.cats) for t in tasks[:MAX_RESULTS]],
            "truncated": len(tasks) > MAX_RESULTS,
        }

    def task_stats(self, from_date: str, to_date: str, group_by: str = "status") -> dict:
        tasks = self._in_range(from_date, to_date)
        if group_by == "category":
            counts = Counter(self.cats.get(t.category_id, "Không có") for t in tasks)
        elif group_by == "level":
            counts = Counter(level_of(t) for t in tasks)
        else:
            counts = Counter(STATUS_VI.get(t.status, t.status) for t in tasks)
        done = sum(t.status == "done" for t in tasks)
        return {
            "total": len(tasks),
            "done": done,
            "percent_done": round(100 * done / len(tasks)) if tasks else 0,
            "by_" + group_by: dict(counts),
        }

    def search_tasks(self, query: str, limit: int = 20) -> dict:
        """Matches words of the query (accents and case ignored) in name, location, note and category."""
        words = [w for w in _fold(query).split() if len(w) > 1]
        scored = []
        for t in self._tasks():
            hay = _fold(" ".join(filter(None, [t.text, t.location, t.note, self.cats.get(t.category_id)])))
            score = sum(w in hay for w in words)
            if score:
                scored.append((score, t))
        scored.sort(key=lambda st: (-st[0], _sort_key(st[1])))
        limit = max(1, min(int(limit or 20), 50))
        return {"count": len(scored), "tasks": [task_json(t, self.cats) for _, t in scored[:limit]]}

    def _category_id(self, name: str | None) -> tuple[uuid.UUID | None, bool]:
        """The user's category with that name (accents and case ignored, then a partial match)."""
        if not name or not name.strip():
            return None, True
        want = _fold(name.strip())
        for exact in (True, False):
            for cid, cname in self.cats.items():
                have = _fold(cname)
                if (have == want) if exact else (want in have or have in want):
                    return cid, True
        return None, False

    def create_tasks(self, tasks: list) -> dict:
        """Adds tasks; each one is checked like the "Tạo việc" form. The valid ones are saved, the others
        come back with the reason, so the model can fix them or tell the user."""
        from .routers.tasks import _check_when   # here: routers import this module's neighbours

        if not isinstance(tasks, list) or not tasks:
            raise ValueError("tasks phải là danh sách có ít nhất 1 việc")
        room = MAX_CREATE_PER_TURN - len(self.created)
        if room <= 0:
            return {"error": "Đã thêm quá nhiều việc trong một câu hỏi"}
        made, failed = [], []
        for i, item in enumerate(tasks[:min(MAX_CREATE, room)], 1):
            try:
                task, warning = self._new_task(item if isinstance(item, dict) else {})
                _check_when(task.year, task.month, task.week, task.day, task.start_time, task.end_time)
            except ValueError as e:
                failed.append({"index": i, "name": (item or {}).get("name") if isinstance(item, dict) else None, "error": str(e)})
                continue
            except Exception as e:   # the HTTPException of _check_when
                failed.append({"index": i, "name": item.get("name"), "error": getattr(e, "detail", str(e))})
                continue
            self.db.add(task)
            made.append((task, warning))
        self.db.commit()
        out = []
        for task, warning in made:
            self.db.refresh(task)
            self.created.append(task)
            self._event("created", [task])
            j = task_json(task, self.cats)
            if warning:
                j["warning"] = warning
            out.append(j)
        result = {"created": out, "count": len(out)}
        if failed:
            result["failed"] = failed
        if len(tasks) > len(made) + len(failed):
            result["skipped"] = f"Chỉ thêm tối đa {MAX_CREATE} việc mỗi lần"
        return result

    def _new_task(self, item: dict) -> tuple[Task, str | None]:
        name = " ".join(str(item.get("name") or "").split())
        if not name:
            raise ValueError("Thiếu tên việc")
        day = date.fromisoformat(str(item.get("date") or ""))   # ValueError when missing / malformed
        scope = item.get("scope") or "day"
        if scope not in LEVELS:
            raise ValueError(f"scope không hợp lệ: {scope}")
        start, end = _parse_time(item.get("start")), _parse_time(item.get("end"))
        if scope != "day":
            start = end = None
        if end and not start:
            end = None
        if start and end and end <= start:   # e.g. past midnight: keep the start
            end = None
        cat_id, found = self._category_id(item.get("category"))
        warning = None if found else f"Không có danh mục \"{item.get('category')}\", việc được thêm không có danh mục"
        status = item.get("status") if item.get("status") in STATUS_VI else "todo"
        task = Task(
            user_id=self.user_id, text=name[:500], year=day.year,
            month=None if scope == "year" else day.month,
            week=_week_row(day) if scope == "week" else None,
            day=day.day if scope == "day" else None,
            start_time=start, end_time=end, category_id=cat_id,
            location=(str(item.get("location") or "").strip()[:200] or None),
            note=(str(item.get("note") or "").strip()[:5000] or None),
            status=status, done=status == "done",
        )
        return task, warning

    def _event(self, kind: str, tasks: list[Task], before: list[dict] | None = None) -> None:
        out = lambda t: TaskOut.model_validate(t).model_dump(mode="json")
        ev = {"type": kind, "tasks": [out(t) for t in tasks]}
        if before is not None:
            ev["before"] = before
        if self.events and self.events[-1]["type"] == kind and kind == "created":
            self.events[-1]["tasks"] += ev["tasks"]
        else:
            self.events.append(ev)

    def _own(self, task_id) -> Task | None:
        try:
            task = self.db.get(Task, uuid.UUID(str(task_id)))
        except ValueError:
            return None
        return task if task is not None and task.user_id == self.user_id else None

    def update_tasks(self, updates: list) -> dict:
        """Changes tasks by id. Only the fields given change; "" clears start, end, location, note, category.
        Moving a task: date (and scope) give its new place; times are kept unless changed."""
        from .routers.tasks import _check_when

        if not isinstance(updates, list) or not updates:
            raise ValueError("updates phải là danh sách có ít nhất 1 việc")
        changed, failed, before = [], [], []
        for i, u in enumerate(updates[:MAX_CHANGE], 1):
            u = u if isinstance(u, dict) else {}
            task = self._own(u.get("id"))
            if task is None:
                failed.append({"index": i, "id": u.get("id"), "error": "Không tìm thấy việc"})
                continue
            snapshot = TaskOut.model_validate(task).model_dump(mode="json")
            try:
                fields = self._changes(task, u)
                _check_when(fields["year"], fields["month"], fields["week"], fields["day"],
                            fields["start_time"], fields["end_time"])
            except ValueError as e:
                failed.append({"index": i, "id": u.get("id"), "error": str(e)})
                continue
            except Exception as e:   # the HTTPException of _check_when
                failed.append({"index": i, "id": u.get("id"), "error": getattr(e, "detail", str(e))})
                continue
            if any(getattr(task, k) != fields[k] for k in ("year", "month", "week", "day", "start_time", "end_time")):
                task.overdue_notified = False   # rescheduled: it may be late again later
                if task.status == "delayed" and "status" not in u:
                    fields["status"], fields["done"] = "todo", False
            for k, v in fields.items():
                setattr(task, k, v)
            changed.append(task)
            before.append(snapshot)
        self.db.commit()
        for task in changed:
            self.db.refresh(task)
        self.updated += changed
        if changed:
            self._event("updated", changed, before)
        result = {"updated": [task_json(t, self.cats) for t in changed], "count": len(changed)}
        if failed:
            result["failed"] = failed
        return result

    def _changes(self, task: Task, u: dict) -> dict:
        """The task's fields after the update u, checked by the caller."""
        f = {k: getattr(task, k) for k in ("text", "year", "month", "week", "day", "start_time", "end_time",
                                             "location", "note", "category_id", "status", "done")}
        if "name" in u:
            name = " ".join(str(u["name"] or "").split())
            if not name:
                raise ValueError("Tên việc không được trống")
            f["text"] = name[:500]
        if u.get("date") or u.get("scope"):
            scope = u.get("scope") or level_of(task)
            if scope not in LEVELS:
                raise ValueError(f"scope không hợp lệ: {scope}")
            day = date.fromisoformat(str(u["date"])) if u.get("date") else _anchor(task)
            f.update(year=day.year, month=None if scope == "year" else day.month,
                     week=_week_row(day) if scope == "week" else None, day=day.day if scope == "day" else None)
            if scope != "day":
                f.update(start_time=None, end_time=None)
        if "start" in u:
            f["start_time"] = _parse_time(u["start"]) if u["start"] else None
            if u["start"] and f["start_time"] is None:
                raise ValueError(f"Giờ bắt đầu không hợp lệ: {u['start']}")
        if "end" in u:
            f["end_time"] = _parse_time(u["end"]) if u["end"] else None
            if u["end"] and f["end_time"] is None:
                raise ValueError(f"Giờ kết thúc không hợp lệ: {u['end']}")
        if f["start_time"] is None:
            f["end_time"] = None
        for key in ("location", "note"):
            if key in u:
                f[key] = (str(u[key] or "").strip()[:200 if key == "location" else 5000]) or None
        if "category" in u:
            cid, found = self._category_id(u["category"])
            if not found:
                raise ValueError(f"Không có danh mục \"{u['category']}\"")
            f["category_id"] = cid
        if "status" in u:
            if u["status"] not in STATUS_VI:
                raise ValueError(f"Trạng thái không hợp lệ: {u['status']}")
            f["status"], f["done"] = u["status"], u["status"] == "done"
        return f

    def delete_tasks(self, ids: list) -> dict:
        if not isinstance(ids, list) or not ids:
            raise ValueError("ids phải là danh sách có ít nhất 1 id")
        room = MAX_DELETE_PER_TURN - len(self.deleted)
        if room <= 0:
            return {"error": "Đã xoá quá nhiều việc trong một câu hỏi"}
        gone, missing = [], []
        for task_id in ids[:min(MAX_CHANGE, room)]:
            task = self._own(task_id)
            if task is None:
                missing.append(str(task_id))
                continue
            gone.append(task)
        if not gone:
            return {"deleted": [], "count": 0, "not_found": missing}
        names = [task_json(t, self.cats) for t in gone]
        self._event("deleted", gone)
        self.deleted += self.events[-1]["tasks"]
        for task in gone:
            self.db.delete(task)
        self.db.commit()
        result = {"deleted": [{"name": n["name"], "when": n["when"]} for n in names], "count": len(gone)}
        if missing:
            result["not_found"] = missing
        return result

    def run(self, name: str, args: dict) -> dict:
        fn = {"list_tasks": self.list_tasks, "task_stats": self.task_stats, "search_tasks": self.search_tasks,
              "create_tasks": self.create_tasks, "update_tasks": self.update_tasks,
              "delete_tasks": self.delete_tasks}.get(name)
        if fn is None:
            return {"error": f"Không có công cụ {name}"}
        try:
            return fn(**args)
        except (TypeError, ValueError) as e:   # bad arguments from the model: let it retry
            return {"error": f"Tham số không hợp lệ: {e}"}


def _anchor(t: Task) -> date:
    """A day inside the task's period and its month (a week can start in the previous month)."""
    a, _ = period_of(t)
    if t.month is not None and (a.year, a.month) != (t.year, t.month):
        return date(t.year, t.month, 1)
    return a


def _week_row(d: date) -> int:
    """Row of d in its month's Sunday-first calendar (1-6)."""
    offset = (date(d.year, d.month, 1).weekday() + 1) % 7
    return (offset + d.day - 1) // 7 + 1


def _parse_time(v) -> time | None:
    m = re.fullmatch(r"\s*(\d{1,2})(?:[:hH](\d{2})?)?\s*", str(v or ""))
    if not m or int(m.group(1)) > 23 or int(m.group(2) or 0) > 59:
        return None
    return time(int(m.group(1)), int(m.group(2) or 0))


def _overlaps(p: tuple[date, date], q: tuple[date, date]) -> bool:
    return p[0] <= q[1] and q[0] <= p[1]


def _fold(s: str) -> str:
    """Lower case without Vietnamese accents: "Sức khoẻ" -> "suc khoe"."""
    s = unicodedata.normalize("NFD", s.lower().replace("đ", "d"))
    return "".join(c for c in s if unicodedata.category(c) != "Mn")


# ---------- Declarations for Gemini ----------
_RANGE = {
    "from_date": {"type": "string", "description": "Ngày đầu khoảng, dạng YYYY-MM-DD"},
    "to_date": {"type": "string", "description": "Ngày cuối khoảng (tính cả ngày này), dạng YYYY-MM-DD"},
}

TOOL_DECLARATIONS = [
    {
        "name": "list_tasks",
        "description": (
            "Liệt kê các việc có thời gian giao với khoảng [from_date, to_date], gồm cả việc Cả năm / Cả tháng / "
            "Cả tuần bao trùm khoảng đó. Dùng cho câu hỏi về lịch trình của một ngày, tuần, tháng, năm."
        ),
        "parameters_json_schema": {
            "type": "object",
            "properties": {
                **_RANGE,
                "status": {"type": "string", "enum": ["todo", "doing", "done", "delayed"],
                           "description": "Lọc theo trạng thái: todo=Cần làm, doing=Đang làm, done=Hoàn thành, delayed=Trễ hạn"},
                "category": {"type": "string", "description": "Lọc theo tên danh mục"},
                "level": {"type": "string", "enum": list(LEVELS),
                          "description": "Chỉ lấy việc ở một cấp: year=Cả năm, month=Cả tháng, week=Cả tuần, day=theo ngày"},
            },
            "required": ["from_date", "to_date"],
        },
    },
    {
        "name": "task_stats",
        "description": "Đếm việc trong khoảng [from_date, to_date]: tổng, số đã hoàn thành, % hoàn thành, và số lượng theo nhóm.",
        "parameters_json_schema": {
            "type": "object",
            "properties": {
                **_RANGE,
                "group_by": {"type": "string", "enum": ["status", "category", "level"]},
            },
            "required": ["from_date", "to_date"],
        },
    },
    {
        "name": "search_tasks",
        "description": "Tìm việc theo từ khoá trong tên, địa điểm, ghi chú, danh mục (không phân biệt dấu). Dùng khi người dùng hỏi theo nội dung chứ không theo thời gian.",
        "parameters_json_schema": {
            "type": "object",
            "properties": {
                "query": {"type": "string"},
                "limit": {"type": "integer", "description": "Số kết quả tối đa (mặc định 20)"},
            },
            "required": ["query"],
        },
    },
    {
        "name": "create_tasks",
        "description": (
            "Thêm một hoặc nhiều việc vào lịch của người dùng (tối đa 20 mỗi lần). Chỉ gọi khi chính người dùng "
            "yêu cầu thêm / tạo / ghi lại / nhắc việc. Trả về các việc đã thêm (có id) và các việc lỗi kèm lý do."
        ),
        "parameters_json_schema": {
            "type": "object",
            "properties": {
                "tasks": {
                    "type": "array",
                    "items": {
                        "type": "object",
                        "properties": {
                            "name": {"type": "string", "description": "Tên việc ngắn gọn, rõ ý (tóm tắt nếu dài)"},
                            "date": {"type": "string", "description": "YYYY-MM-DD. Với scope week/month/year: một ngày bất kỳ trong tuần/tháng/năm đó"},
                            "scope": {"type": "string", "enum": list(LEVELS),
                                      "description": "day (mặc định: một ngày, có thể kèm giờ), week=Cả tuần, month=Cả tháng, year=Cả năm"},
                            "start": {"type": "string", "description": "Giờ bắt đầu HH:MM (24h), chỉ với scope day"},
                            "end": {"type": "string", "description": "Giờ kết thúc HH:MM (24h), sau giờ bắt đầu"},
                            "location": {"type": "string"},
                            "note": {"type": "string", "description": "Thông tin khác: chi phí, người liên quan, chi tiết…"},
                            "category": {"type": "string", "description": "Tên một danh mục có sẵn của người dùng"},
                            "status": {"type": "string", "enum": ["todo", "doing", "done", "delayed"]},
                        },
                        "required": ["name", "date"],
                    },
                },
            },
            "required": ["tasks"],
        },
    },
    {
        "name": "update_tasks",
        "description": (
            "Sửa các việc có sẵn theo id (lấy id từ list_tasks / search_tasks). Chỉ gửi các trường cần đổi. "
            "Đổi thời gian: date (+ scope nếu đổi cấp); giờ giữ nguyên nếu không gửi start/end. "
            "Gửi chuỗi rỗng \"\" để xoá giờ, địa điểm, ghi chú hoặc danh mục."
        ),
        "parameters_json_schema": {
            "type": "object",
            "properties": {
                "updates": {
                    "type": "array",
                    "items": {
                        "type": "object",
                        "properties": {
                            "id": {"type": "string"},
                            "name": {"type": "string"},
                            "date": {"type": "string", "description": "YYYY-MM-DD, ngày mới (hoặc một ngày trong tuần/tháng/năm mới)"},
                            "scope": {"type": "string", "enum": list(LEVELS)},
                            "start": {"type": "string", "description": "HH:MM, hoặc \"\" để bỏ giờ (thành Cả ngày)"},
                            "end": {"type": "string", "description": "HH:MM, hoặc \"\""},
                            "location": {"type": "string"},
                            "note": {"type": "string", "description": "Ghi chú mới (thay toàn bộ ghi chú cũ)"},
                            "category": {"type": "string", "description": "Tên danh mục có sẵn, hoặc \"\""},
                            "status": {"type": "string", "enum": ["todo", "doing", "done", "delayed"]},
                        },
                        "required": ["id"],
                    },
                },
            },
            "required": ["updates"],
        },
    },
    {
        "name": "delete_tasks",
        "description": "Xoá các việc theo id (lấy id từ list_tasks / search_tasks). Tối đa 20 mỗi lần.",
        "parameters_json_schema": {
            "type": "object",
            "properties": {"ids": {"type": "array", "items": {"type": "string"}}},
            "required": ["ids"],
        },
    },
]
