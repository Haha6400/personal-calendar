"""The HTML export: a Year or Month plan as one self-contained page with a working tick box per task.

The page is written here, from the user's tasks, and saved in html_exports. Everything the user typed is
escaped. A click on a tick box sends the change to PATCH /api/exports/{id}, which rewrites that box in the
saved page (set_tick); the line through a finished task is plain CSS on the ticked box."""

import uuid
from collections.abc import Iterable
from datetime import date, time, timedelta
from html import escape

from .assistant_tools import level_of, month_week_start, period_of
from .models import Category, Task

MONTHS = ("January", "February", "March", "April", "May", "June",
          "July", "August", "September", "October", "November", "December")
WEEKDAYS = ("sun", "mon", "tue", "wed", "thu", "fri", "sat")
NO_CATEGORY = "#9aa0a6"


def _box(task_id: uuid.UUID, done: bool) -> str:
    """The tick box of a task. set_tick looks for exactly this text; an escaped name cannot contain it."""
    return f'<input type="checkbox" autocomplete="off" data-id="{task_id}"{" checked" if done else ""}>'


def set_tick(html: str, task_id: uuid.UUID, done: bool) -> str | None:
    """The page with one box ticked or cleared; None when the task is not on it."""
    old, new = _box(task_id, not done), _box(task_id, done)
    if old in html:
        return html.replace(old, new)
    return html if new in html else None


def as_copy(html: str, online_url: str) -> str:
    """The page as a file to download: it links back to the saved one."""
    return html.replace('data-online=""', f'data-online="{escape(online_url)}"', 1)


def _clock(t: time) -> str:
    """9am, 3:30pm (as on the calendar)"""
    minutes = f":{t.minute:02d}" if t.minute else ""
    return f"{t.hour % 12 or 12}{minutes}{'am' if t.hour < 12 else 'pm'}"


def _by_card(t: Task):
    return t.done, t.created_at


def _by_day(t: Task):
    return t.done, t.start_time is not None, t.start_time or time.min, t.created_at


def _tasks(tasks: Iterable[Task], colors: dict[uuid.UUID, str]) -> str:
    out = []
    for t in tasks:
        color = escape(colors.get(t.category_id, NO_CATEGORY))
        at = f"<b>{_clock(t.start_time)}</b> " if t.start_time else ""
        out.append(f'<label class="t" style="--c:{color}">{_box(t.id, t.done)}'
                   f'<span>{at}<span class="n">{escape(t.text)}</span></span></label>')
    return "".join(out)


def _year(year: int, tasks: list[Task], colors) -> tuple[str, str, list[Task]]:
    goals = sorted((t for t in tasks if level_of(t) == "year" and t.year == year), key=_by_card)
    shown, cards = list(goals), []
    for m, name in enumerate(MONTHS, 1):
        own = sorted((t for t in tasks if level_of(t) == "month" and (t.year, t.month) == (year, m)), key=_by_card)
        shown += own
        cards.append(f'<section class="card"><h2>{name}<span class="count"></span></h2>{_tasks(own, colors)}</section>')
    return _tasks(goals, colors), f'<div class="cards">{"".join(cards)}</div>', shown


def _month(year: int, month: int, tasks: list[Task], colors) -> tuple[str, str, list[Task]]:
    goals = sorted((t for t in tasks if level_of(t) == "month" and (t.year, t.month) == (year, month)), key=_by_card)
    shown, rows = list(goals), []
    sunday = month_week_start(year, month, 1)
    while sunday <= date(year, month, 28) or sunday.month == month:
        week = sorted((t for t in tasks if level_of(t) == "week" and period_of(t)[0] == sunday), key=_by_card)
        shown += week
        cells = []
        for d in (sunday + timedelta(days=i) for i in range(7)):
            own = sorted((t for t in tasks if level_of(t) == "day" and period_of(t)[0] == d), key=_by_day)
            out = d.month != month
            if not out:
                shown += own
            label = f"{MONTHS[d.month - 1][:3]} 1" if d.day == 1 else d.day
            cells.append(f'<div class="day{" out" if out else ""}"><h3>{label}</h3>{_tasks(own, colors)}</div>')
        band = f'<div class="band"><b>Cả tuần</b><div class="flow">{_tasks(week, colors)}</div></div>' if week else ""
        rows.append(f'<div class="week">{band}<div class="days">{"".join(cells)}</div></div>')
        sunday += timedelta(days=7)
    head = "".join(f"<span>{w}</span>" for w in WEEKDAYS)
    cal = f'<div class="scroll"><div class="cal"><div class="wd">{head}</div>{"".join(rows)}</div></div>'
    return _tasks(goals, colors), cal, shown


def render(export_id: uuid.UUID, kind: str, ratio: str, year: int, month: int | None, today: date,
           tasks: list[Task], categories: list[Category]) -> str:
    """`tasks`: the user's tasks of the period; those of hidden categories are left out here."""
    colors = {c.id: c.color for c in categories}
    hidden = {c.id for c in categories if not c.visible}
    tasks = [t for t in tasks if t.category_id not in hidden]
    if kind == "year":
        title, subtitle, strip_label = str(year), "Kế hoạch năm", "Cả năm"
        strip, body, shown = _year(year, tasks, colors)
    else:
        title, subtitle, strip_label = f"{MONTHS[month - 1]} {year}", "Kế hoạch tháng", "Cả tháng"
        strip, body, shown = _month(year, month, tasks, colors)
    used = {t.category_id for t in shown}
    legend = "".join(f'<span><i style="background:{escape(c.color)}"></i>{escape(c.name)}</span>'
                     for c in categories if c.id in used)
    goals = f'<div class="goals"><b>{strip_label}</b><div class="flow">{strip}</div></div>' if strip else ""
    shape = "wide" if ratio == "16:9" else "tall"
    paper = "13.333in 7.5in" if ratio == "16:9" else "8.27in 11.03in"
    return f"""<!DOCTYPE html>
<html lang="vi" data-export="{export_id}" data-online="">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title} · {subtitle}</title>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>@page {{ size: {paper}; margin: 0; }}{STYLE}</style>
</head>
<body>
<p class="msg" id="msg" role="status" hidden></p>
<main class="page {shape}">
<header><h1>{title}</h1><span class="kind">{subtitle}</span><span class="total" id="total"></span></header>
{goals}
{body}
<footer>{legend}<span class="date">Xuất ngày {today.day}/{today.month}/{today.year}</span></footer>
</main>
<script>{SCRIPT}</script>
</body>
</html>
"""


STYLE = """
* { box-sizing: border-box; }
body { margin: 0; padding: 24px; background: #ececee; color: #121212; font: 500 14px/1.35 "Inter", system-ui, -apple-system, "Segoe UI", sans-serif; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.page { display: flex; flex-direction: column; gap: 16px; margin: 0 auto; padding: 40px; background: #fff; border-radius: 6px; box-shadow: 0 6px 24px rgba(0,0,0,.12); }
.page.wide { max-width: 1600px; aspect-ratio: 16 / 9; }
.page.tall { max-width: 1000px; aspect-ratio: 3 / 4; }
header { display: flex; align-items: baseline; flex-wrap: wrap; gap: 6px 14px; }
h1 { margin: 0; font-size: 38px; line-height: 1.1; letter-spacing: -.02em; }
.kind { font-size: 19px; color: #8a5bb8; }
.total { margin-left: auto; font-size: 15px; color: #6b6b73; }
.goals, .band { display: flex; gap: 14px; }
.goals > b, .band > b { flex-shrink: 0; padding-top: 5px; color: #8a5bb8; }
.flow { display: flex; flex-wrap: wrap; gap: 5px; min-width: 0; }
.t { display: flex; align-items: flex-start; gap: 7px; min-width: 0; padding: 4px 9px; border: 1px solid color-mix(in srgb, var(--c) 28%, white); border-radius: 8px; background: color-mix(in srgb, var(--c) 14%, white); color: color-mix(in srgb, var(--c) 62%, #161616); cursor: pointer; }
.t:hover { background: color-mix(in srgb, var(--c) 22%, white); }
.t > span { min-width: 0; overflow-wrap: anywhere; }
.t b { white-space: nowrap; }
.t input { appearance: none; -webkit-appearance: none; color: inherit; flex-shrink: 0; width: 15px; height: 15px; margin: 2px 0 0; border: 1.5px solid currentColor; border-radius: 4px; background: #fff; cursor: pointer; }
.t input:focus-visible { outline: 2px solid #8a5bb8; outline-offset: 2px; }
.t input:checked { background: #77777f url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='white' stroke-width='4' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m5 12.5 4.5 4.5L19 7.5'/%3E%3C/svg%3E") center / 100%; border-color: #77777f; }
.t:has(input:checked) { color: #77777f; }
.t input:checked + span .n { text-decoration: line-through; }
.cards { flex: 1; display: grid; grid-auto-rows: minmax(max-content, 1fr); gap: 14px; }
.wide .cards { grid-template-columns: repeat(4, minmax(0, 1fr)); }
.tall .cards { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.card { display: flex; flex-direction: column; gap: 5px; padding: 14px; border: 1px solid #e4e4e7; border-radius: 16px; background: #fafafa; }
.card h2 { display: flex; align-items: baseline; justify-content: space-between; margin: 0 2px 8px; font-size: 18px; }
.count { font-size: 13px; font-weight: 600; color: #6b6b73; }
.scroll { flex: 1; display: flex; min-width: 0; overflow-x: auto; }
.cal { flex: 1; display: flex; flex-direction: column; min-width: 720px; }
.wd, .days { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); }
.wd span { padding: 0 8px 6px; color: #6b6b73; }
.week { flex: 1 0 auto; display: flex; flex-direction: column; border: 1px solid #e4e4e7; border-bottom: 0; }
.week:last-child { border-bottom: 1px solid #e4e4e7; }
.band { padding: 6px 8px; background: #faf7fd; }
.days { flex: 1; }
.day { display: flex; flex-direction: column; gap: 4px; min-height: 84px; padding: 6px; font-size: 13px; }
.day + .day { border-left: 1px solid #e4e4e7; }
.day h3 { margin: 0 2px 3px; font-size: 15px; }
.day.out { opacity: .5; }
footer { display: flex; flex-wrap: wrap; gap: 6px 18px; font-size: 13px; color: #6b6b73; }
footer i { display: inline-block; width: 11px; height: 11px; margin-right: 6px; border-radius: 3px; }
.date { margin-left: auto; }
.msg { position: sticky; top: 0; z-index: 1; width: fit-content; max-width: 100%; margin: 0 auto 14px; padding: 9px 16px; border-radius: 10px; background: #111; color: #fff; }
.msg.pop { position: fixed; top: 16px; left: 50%; transform: translateX(-50%); margin: 0; }
.msg.bad { background: #b3261e; }
.msg a { color: #d9bff0; }
[hidden] { display: none !important; }
@media (max-width: 760px) {
  body { padding: 0; }
  .page { padding: 20px 16px; border-radius: 0; }
  .page.wide, .page.tall { aspect-ratio: auto; }
  .wide .cards, .tall .cards { grid-template-columns: 1fr; }
  .goals { flex-direction: column; gap: 4px; }
}
@media print {
  body { padding: 0; background: #fff; }
  .page { max-width: none !important; border-radius: 0; box-shadow: none; }
  .msg { display: none; }
}
"""

# On the saved page a tick goes to the server. A downloaded copy has no login, so it keeps its ticks in the browser.
SCRIPT = """
(() => {
  const { export: id, online } = document.documentElement.dataset;
  const saved = location.pathname === "/api/exports/" + id;
  const boxes = [...document.querySelectorAll("input[data-id]")];
  const msg = document.getElementById("msg");
  const share = (list) => list.length ? list.filter((b) => b.checked).length + "/" + list.length : "";

  function count() {
    const own = share(boxes.filter((b) => !b.closest(".out")));
    document.getElementById("total").textContent = own && own + " việc hoàn thành";
    for (const c of document.querySelectorAll(".count")) c.textContent = share([...c.closest(".card").querySelectorAll("input")]);
  }

  let timer;
  function say(text, bad) {
    clearTimeout(timer);
    msg.textContent = text;
    msg.classList.add("pop");   // over the page, which must not move under the pointer
    msg.classList.toggle("bad", !!bad);
    msg.hidden = false;
    if (!bad) timer = setTimeout(() => (msg.hidden = true), 1500);
  }

  // one request at a time, so quick clicks are saved in order
  let queue = Promise.resolve();
  function send(box) {
    const done = box.checked;
    queue = queue.then(async () => {
      try {
        const res = await fetch(location.pathname, {
          method: "PATCH", credentials: "same-origin", keepalive: true,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ task_id: box.dataset.id, done }),
        });
        if (!res.ok) throw new Error(res.status === 401 ? "Bạn cần đăng nhập lại để lưu." : res.status === 404 ? "File này đã bị xoá." : "Có lỗi khi lưu.");
        say("Đã lưu");
      } catch (e) {
        if (box.checked === done) box.checked = !done;
        count();
        say("Chưa lưu được dấu tích. " + (e instanceof TypeError ? "Kiểm tra kết nối mạng." : e.message), true);
      }
    });
  }

  const key = "export-" + id;
  let local = {};
  if (!saved) {
    try { local = JSON.parse(localStorage.getItem(key)) || {}; } catch {}
    for (const b of boxes) if (b.dataset.id in local) b.checked = local[b.dataset.id];
    msg.textContent = "Bản tải về: dấu tích chỉ lưu trong trình duyệt này. ";
    if (online) msg.append(Object.assign(document.createElement("a"), { href: online, textContent: "Mở bản đã lưu" }));
    msg.hidden = false;
  }

  document.addEventListener("change", (e) => {
    const box = e.target;
    if (!box.dataset.id) return;
    count();
    if (saved) return send(box);
    local[box.dataset.id] = box.checked;
    try { localStorage.setItem(key, JSON.stringify(local)); } catch {}
  });
  count();
})();
"""
