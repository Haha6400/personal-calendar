// ===== Calendar To-do — vanilla JS frontend talking to the FastAPI backend =====

const MONTHS = ["January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"];
const MONTHS_SHORT = MONTHS.map((m) => m.slice(0, 3));
const WEEKDAYS = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
const PALETTE = ["#ad8ee8", "#e66f6f", "#5fc77a", "#f2a250", "#4a8ff7",
  "#e7c65a", "#e06c9f", "#9bd16b", "#4fc3d9", "#c58af9"];
const HOUR_PX = 88;          // must match --hour in style.css
const CARD_MAX_TASKS = 5;    // lines per month in Year view and per year in Schedule; more than this collapses into an "x công việc khác" line
const CELL_MAX_TASKS = 3;    // lines per Month cell; more "Cả ngày" tasks than this collapse the same way
// A task's status shows as the dot before its name; its category colours the text and its box.
const STATUSES = [
  { id: "todo", label: "Cần làm", color: "#f2c230" },
  { id: "doing", label: "Đang làm", color: "#2fb866" },
  { id: "done", label: "Hoàn thành", color: "#3b82f6" },
  { id: "delayed", label: "Trễ hạn", color: "#ef4444" },
];
const statusOf = (t) => STATUSES.find((s) => s.id === t.status) || STATUSES[0];

// ---------- State ----------
const today = new Date();
let user = null;
let state = { cats: [], tasks: {} };   // tasks: { "YYYY-MM": [task, ...] }; whole-year tasks under "YYYY-00"
let view = "year";                     // "schedule" (years) | "year" | "month"
let cursor = startOfDay(today);        // the date the current view is built around
let dlg = null;                        // open task dialog, see openDialog()
let filter = "all";
let search = "";
let authMode = "login";
let detailId = null;                   // task shown in the detail popup
let dayDate = null;                    // day shown in the day popup (a click on a Month cell)

let look = document.documentElement.dataset.look === "poster" ? "poster" : "green";   // see LOOKS

function startOfDay(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
const keyOf = (y, m) => `${y}-${String(m + 1).padStart(2, "0")}`;
const keyOfDate = (d) => keyOf(d.getFullYear(), d.getMonth());
const yearKey = (y) => `${y}-00`;
const tasksOf = (k) => (state.tasks[k] ||= []);
const catById = (id) => state.cats.find((c) => c.id === id) || { color: "#9aa0a6", name: "Không có", visible: true };
const isVisible = (t) => catById(t.cat).visible;
const matchesSearch = (t) => !search || t.text.toLowerCase().includes(search);
const daysIn = (y, m) => new Date(y, m + 1, 0).getDate();
const isToday = (y, m, d) => y === today.getFullYear() && m === today.getMonth() && d === today.getDate();
const $ = (id) => document.getElementById(id);

// ---------- Time helpers ----------
const pad = (n) => String(n).padStart(2, "0");
const toMin = (hhmm) => { const [h, m] = hhmm.split(":").map(Number); return h * 60 + m; };
const toHHMM = (min) => `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;
const nowMin = () => { const n = new Date(); return n.getHours() * 60 + n.getMinutes(); };

// 8:00 -> "8", 10:30 -> "10:30" (+ "am"/"pm" when withSuffix)
function fmtClock(min, withSuffix = true) {
  const h = Math.floor(min / 60) % 24, m = min % 60;
  return `${h % 12 || 12}${m ? ":" + pad(m) : ""}${withSuffix ? (h < 12 ? "am" : "pm") : ""}`;
}
// "8 – 9am", "11:30am – 12:30pm"
function fmtRange(s, e) {
  const am = (x) => Math.floor(x / 60) % 24 < 12;
  return am(s) === am(e) ? `${fmtClock(s, false)} – ${fmtClock(e)}` : `${fmtClock(s)} – ${fmtClock(e)}`;
}
// Minutes of a timed task; a task without an end time lasts one hour.
function span(t) {
  const s = toMin(t.start);
  return [s, t.end ? toMin(t.end) : Math.min(s + 60, 24 * 60)];
}
function tzLabel() {
  const off = -new Date().getTimezoneOffset(), a = Math.abs(off);
  return `GMT${off >= 0 ? "+" : "-"}${Math.floor(a / 60)}${a % 60 ? ":" + pad(a % 60) : ""}`;
}

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") node.className = v;
    else if (k === "style") node.style.cssText = v;
    else if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) node.setAttribute(k, v === true ? "" : v);
  }
  for (const c of children.flat()) if (c != null) node.append(c);
  return node;
}

// ---------- API ----------
class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

async function api(path, { method = "GET", body } = {}) {
  const res = await fetch("/api" + path, {
    method,
    credentials: "same-origin",
    headers: body ? { "Content-Type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 204) return null;
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const d = data?.detail;
    const msg = typeof d === "string" ? d : Array.isArray(d) ? d.map((x) => x.msg).join(", ") : res.statusText;
    if (res.status === 401 && user) showAuth();   // session expired
    throw new ApiError(res.status, msg);
  }
  return data;
}

// Runs an action and shows any error as a toast.
async function run(fn) {
  try { await fn(); }
  catch (e) { if (!(e instanceof ApiError && e.status === 401)) toast(e.message || "Có lỗi xảy ra"); }
}

let toastTimer;
function toast(msg) {
  const t = $("toast");
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), 3500);
}

// A task is set on a whole year (no month), a whole month, a week (row of the month calendar), a day,
// or a time on a day.
const fromApi = (t) => ({
  id: t.id, text: t.text, done: t.done, week: t.week, day: t.day, cat: t.category_id,
  year: t.year, month: t.month, created: Date.parse(t.created_at),
  start: t.start_time ? t.start_time.slice(0, 5) : null,
  end: t.end_time ? t.end_time.slice(0, 5) : null,
  location: t.location, note: t.note, status: t.status || (t.done ? "done" : "todo"),
});

const taskKey = (t) => keyOf(t.year, (t.month || 0) - 1);   // no month -> "YYYY-00"
const levelOf = (t) => (t.month == null ? "year" : t.day ? "day" : t.week ? "week" : "month");

function putTask(t) {
  const list = tasksOf(taskKey(t));
  const i = list.findIndex((x) => x.id === t.id);
  if (i >= 0) list[i] = t; else list.push(t);
}

function dropTask(t) {
  const k = taskKey(t);
  state.tasks[k] = tasksOf(k).filter((x) => x.id !== t.id);
}

async function loadAll() {
  const [cats, tasks] = await Promise.all([api("/categories"), api("/tasks")]);
  state = { cats, tasks: {} };
  for (const t of tasks) putTask(fromApi(t));
  renderAll();
}

async function patchTask(t, changes) {
  const next = fromApi(await api(`/tasks/${t.id}`, { method: "PATCH", body: changes }));
  dropTask(t);   // it may have moved to another month or year
  putTask(next);
  renderAll();
}


// Visible tasks set on a given date (searched, category filter applied).
function tasksOnDate(date) {
  return (state.tasks[keyOfDate(date)] || [])
    .filter((t) => t.day === date.getDate() && isVisible(t) && matchesSearch(t))
    .sort(byDayOrder);
}

// Weeks: row w of month m's Sunday-first calendar starts on monthWeekStart(y, m, w).
const weeksIn = (y, m) => Math.ceil((new Date(y, m, 1).getDay() + daysIn(y, m)) / 7);
const monthWeekStart = (y, m, w) => addDays(weekStart(new Date(y, m, 1)), (w - 1) * 7);
const WEEK_MS = 7 * 864e5;
// the row of its own month's calendar a date sits in
const weekRow = (d) => Math.round((weekStart(d) - weekStart(new Date(d.getFullYear(), d.getMonth(), 1))) / WEEK_MS) + 1;

// "Cả tuần" tasks of the week starting on `sunday`. A week spanning two months is a row of both.
function weekTasks(sunday) {
  const refs = [];
  for (const d of [sunday, addDays(sunday, 6)]) {
    const y = d.getFullYear(), m = d.getMonth();
    if (!refs.some((r) => r.y === y && r.m === m)) refs.push({ y, m, w: Math.round((sunday - weekStart(new Date(y, m, 1))) / WEEK_MS) + 1 });
  }
  return refs.flatMap((r) => (state.tasks[keyOf(r.y, r.m)] || []).filter((t) => !t.day && t.week === r.w && isVisible(t)));
}

// "1–7/2", "29/3–4/4"
function fmtSpan(sunday) {
  const sat = addDays(sunday, 6);
  return sunday.getMonth() === sat.getMonth()
    ? `${sunday.getDate()}–${sat.getDate()}/${sat.getMonth() + 1}`
    : `${sunday.getDate()}/${sunday.getMonth() + 1}–${sat.getDate()}/${sat.getMonth() + 1}`;
}

// "1 – 7 February 2026", "29 Jan – 4 Feb 2026", "28 Dec 2025 – 3 Jan 2026"
function weekLabel(a) {
  const b = addDays(a, 6);
  if (a.getMonth() === b.getMonth()) return `${a.getDate()} – ${b.getDate()} ${MONTHS[a.getMonth()]} ${a.getFullYear()}`;
  if (a.getFullYear() === b.getFullYear()) {
    return `${a.getDate()} ${MONTHS_SHORT[a.getMonth()]} – ${b.getDate()} ${MONTHS_SHORT[b.getMonth()]} ${b.getFullYear()}`;
  }
  return `${a.getDate()} ${MONTHS_SHORT[a.getMonth()]} ${a.getFullYear()} – ${b.getDate()} ${MONTHS_SHORT[b.getMonth()]} ${b.getFullYear()}`;
}

// Unfinished first, then by day (whole-month tasks first), then oldest first.
const byCardOrder = (a, b) => a.done - b.done || (a.day || 0) - (b.day || 0) || a.created - b.created;
// Within a day: untimed first, then by start time.
const byDayOrder = (a, b) => (a.start ? toMin(a.start) : -1) - (b.start ? toMin(b.start) : -1) || a.created - b.created;

// ---------- Auth ----------
function showAuth() {
  user = null;
  state = { cats: [], tasks: {} };
  chat = { messages: [], busy: false };
  $("chat").hidden = true;
  $("sidebar").classList.remove("chatting");
  $("railChat").setAttribute("aria-expanded", "false");
  notes = [];
  $("notif").hidden = true;
  $("railBell").setAttribute("aria-expanded", "false");
  $("overduePop").hidden = true;
  closeDialog();
  closeDay();
  closeDetail();
  if (!$("importDlg").hidden) closeImport();
  $("exportDlg").hidden = true;
  $("accountMenu").hidden = true;
  $("auth").hidden = false;
  setAuthMode(authMode);
  renderAll();
  $("authEmail").focus();
}

async function enterApp(u) {
  user = u;
  $("auth").hidden = true;
  $("avatarBtn").textContent = u.email[0];
  $("avatarBtn").title = u.email;
  $("accountEmail").textContent = u.email;
  await loadAll();
  syncNotes().catch(() => {});
}

function setAuthMode(mode) {
  authMode = mode;
  const login = mode === "login";
  $("authTitle").textContent = login ? "Đăng nhập" : "Tạo tài khoản";
  $("authSubmit").textContent = login ? "Đăng nhập" : "Đăng ký";
  $("authSwitchText").textContent = login ? "Chưa có tài khoản?" : "Đã có tài khoản?";
  $("authSwitch").textContent = login ? "Đăng ký" : "Đăng nhập";
  $("authPassword").minLength = login ? 1 : 8;
  $("authPassword").autocomplete = login ? "current-password" : "new-password";
  $("authPassword").placeholder = login ? "" : "Ít nhất 8 ký tự";
  $("authError").hidden = true;
}

$("authSwitch").onclick = () => setAuthMode(authMode === "login" ? "register" : "login");

$("authForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = $("authSubmit");
  btn.disabled = true;
  $("authError").hidden = true;
  try {
    const u = await api(`/auth/${authMode}`, {
      method: "POST",
      body: { email: $("authEmail").value.trim(), password: $("authPassword").value },
    });
    $("authPassword").value = "";
    await enterApp(u);
  } catch (err) {
    $("authError").textContent = err.message;
    $("authError").hidden = false;
  } finally {
    btn.disabled = false;
  }
});

$("avatarBtn").onclick = (e) => { e.stopPropagation(); $("accountMenu").hidden = !$("accountMenu").hidden; };
document.addEventListener("click", (e) => {
  if (!e.target.closest(".account")) $("accountMenu").hidden = true;
  if (!e.target.closest(".view-picker")) toggleViewMenu(false);
  if (!e.target.closest(".shortcuts")) $("shortcutsPop").hidden = true;
});
$("logoutBtn").onclick = () => run(async () => {
  await api("/auth/logout", { method: "POST" });
  showAuth();
});

// ---------- Views: navigation ----------
const VIEWS = [
  { id: "month", label: "Month", key: "m" },
  { id: "year", label: "Year", key: "y" },
  { id: "schedule", label: "Schedule", key: "a" },   // 12 years, one card each
];
const schedStart = () => cursor.getFullYear() - 4;   // first year on the Schedule page

// Switching view without a date: today if it is in the period on screen, else the start of that period.
function setView(id, date) {
  if (!date && id !== view) {
    const [a, b] = shownRange();
    const now = startOfDay(new Date());
    date = now >= a && now <= b ? now : a;
  }
  view = id;
  if (date) cursor = startOfDay(date);
  renderViewMenu();
  renderMain();
}

// First and last day of the period on screen.
function shownRange() {
  const y = cursor.getFullYear(), m = cursor.getMonth();
  if (view === "schedule") return [new Date(schedStart(), 0, 1), new Date(schedStart() + 11, 11, 31)];
  if (view === "year") return [new Date(y, 0, 1), new Date(y, 11, 31)];
  return [new Date(y, m, 1), new Date(y, m, daysIn(y, m))];
}

// The second half of the title, which opens the view menu: "Day", "Week", "Month", "Year".
function viewLabel() {
  return VIEWS.find((v) => v.id === view).label;
}

function renderViewMenu() {
  $("viewLabel").textContent = viewLabel();
  $("viewMenu").replaceChildren(...VIEWS.map((v) => el("button", {
    role: "menuitemradio",
    "aria-checked": v.id === view ? "true" : "false",
    class: v.id === view ? "active" : "",
    onclick: () => { toggleViewMenu(false); setView(v.id); },
  }, el("span", {}, v.label), el("kbd", {}, v.key.toUpperCase()))));
}

function toggleViewMenu(open = $("viewMenu").hidden) {
  $("viewMenu").hidden = !open;
  $("viewBtn").setAttribute("aria-expanded", String(open));
}

const weekStart = (d) => addDays(d, -d.getDay());   // weeks start on Sunday

// Moves the cursor one period back (-1) or forward (+1).
function shift(dir) {
  const y = cursor.getFullYear(), m = cursor.getMonth(), d = cursor.getDate();
  if (view === "schedule" || view === "year") {
    const ny = y + dir * (view === "schedule" ? 12 : 1);
    cursor = new Date(ny, m, Math.min(d, daysIn(ny, m)));
  }
  else {
    const t = new Date(y, m + dir, 1);
    cursor = new Date(t.getFullYear(), t.getMonth(), Math.min(d, daysIn(t.getFullYear(), t.getMonth())));
  }
  renderMain();
}

// First half of the title: the day, week, month, year or years being shown.
function periodLabel() {
  const y = cursor.getFullYear(), m = cursor.getMonth();
  if (view === "schedule") return `${schedStart()} – ${schedStart() + 11}`;
  if (view === "year") return String(y);
  return `${MONTHS[m]} ${y}`;
}

function renderMain() {
  const main = $("mainView");

  $("periodLabel").textContent = periodLabel();
  $("viewLabel").textContent = viewLabel();
  const unit = { schedule: "12 năm", year: "Năm", month: "Tháng" }[view];
  $("prevBtn").title = `${unit} trước`;
  $("nextBtn").title = `${unit} sau`;

  if (view === "schedule") main.replaceChildren(renderSchedule());
  else if (view === "year") main.replaceChildren(renderYear());
  else main.replaceChildren(renderMonthView());

  // remaining tasks in the cursor's year
  const y = cursor.getFullYear();
  let left = (state.tasks[yearKey(y)] || []).filter((t) => !t.done && isVisible(t)).length;
  for (let m = 0; m < 12; m++) left += (state.tasks[keyOf(y, m)] || []).filter((t) => !t.done && isVisible(t)).length;
  $("yearStats").textContent = `${left} việc còn lại`;
}

// ---------- Look: two designs of the same app ----------
// Each has its stylesheet in themes/ (index.html turns on the chosen one) and its own Year view.
// The choice is kept in this browser.
const LOOKS = { green: "Xanh", poster: "Poster" };
const otherLook = () => (look === "green" ? "poster" : "green");
function labelLook() {
  $("railLook").title = `Đổi sang giao diện ${LOOKS[otherLook()]} (G)`;
  $("railLook").setAttribute("aria-label", `Đổi sang giao diện ${LOOKS[otherLook()]}`);
}
function switchLook() {
  look = otherLook();
  applyLook(look);   // in index.html
  try { localStorage.setItem("look", look); } catch {}
  labelLook();
  renderAll();
}
$("railLook").onclick = switchLook;
labelLook();

// ---------- Schedule view (years): a grid of cards ----------
// One card: name, done/total, its tasks (finished ones at the bottom; too many collapse into an
// "x công việc khác" line that opens the list popup) and "+ Thêm mới". A click opens the period.
function taskCard({ name, title, list, current, onOpen, onMore, onAdd }) {
  const done = list.filter((t) => t.done).length;
  const shown = list.filter(matchesSearch).sort(byCardOrder);
  const head = el("div", { class: "month-head" },
    el("span", { class: "month-name" }, name),
    list.length ? el("span", { class: "month-badge" + (done === list.length ? " all-done" : "") }, `${done}/${list.length}`) : null,
    list.length ? el("div", { class: "month-bar" }, el("div", { style: `width:${(done / list.length) * 100}%` })) : null,
  );
  const cut = shown.length > CARD_MAX_TASKS;
  const items = el("ul", { class: "card-tasks" },
    (cut ? shown.slice(0, CARD_MAX_TASKS - 1) : shown).map((t) => renderCardTask(t)),
    cut ? el("li", {}, el("button", {
      class: "card-more", title: `Xem tất cả ${shown.length} việc`,
      onclick: (e) => { e.stopPropagation(); onMore(); },
    }, `${shown.length - (CARD_MAX_TASKS - 1)} công việc khác`)) : null,
  );
  const empty = !shown.length && search ? el("div", { class: "card-empty" }, "Không có việc khớp") : null;
  return el("section", {
    class: "month-card" + (current ? " current" : ""), tabindex: 0, title,
    onclick: onOpen,
    onkeydown: (e) => { if (e.key === "Enter" && e.target === e.currentTarget) onOpen(); },
  }, head, items, empty, addButton(onAdd));
}

// Schedule: 12 years, each card listing its "Cả năm" tasks.
function renderSchedule() {
  const grid = el("div", { class: "year-grid" });
  for (let y = schedStart(); y < schedStart() + 12; y++) {
    const current = y === today.getFullYear();
    grid.append(taskCard({
      name: String(y), title: `Xem năm ${y}`, current,
      list: (state.tasks[yearKey(y)] || []).filter(isVisible),
      onOpen: () => setView("year", current ? today : new Date(y, 0, 1)),
      onMore: () => openList("year", new Date(y, 0, 1)),
      onAdd: () => openCreate({ y }),
    }));
  }
  return grid;
}

// ---------- Year view (the home page) ----------
// 12 months with their "Cả tháng" tasks, drawn as the current look has it: a menu grouped by quarter
// (Xanh) or a wall of pictures (Poster). A click on a month opens its Month view.
function monthData(year, m) {
  const current = year === today.getFullYear() && m === today.getMonth();
  const list = (state.tasks[keyOf(year, m)] || []).filter((t) => levelOf(t) === "month" && isVisible(t));
  const shown = list.filter(matchesSearch).sort(byCardOrder);
  const cut = shown.length > CARD_MAX_TASKS;
  return {
    current, total: list.length,
    done: list.filter((t) => t.done).length,
    late: list.filter((t) => t.status === "delayed").length,
    tasks: cut ? shown.slice(0, CARD_MAX_TASKS - 1) : shown,
    more: cut ? shown.length - (CARD_MAX_TASKS - 1) : 0,
    noMatch: !shown.length && !!search,
  };
}

function monthSection(cls, year, m, d, ...children) {
  const open = () => setView("month", d.current ? today : new Date(year, m, 1));
  return el("section", {
    class: cls + (d.current ? " current" : ""), tabindex: 0, title: `Xem ${MONTHS[m]}`,
    onclick: open, onkeydown: (e) => { if (e.key === "Enter" && e.target === e.currentTarget) open(); },
  }, ...children);
}
const inner = (fn) => (e) => { e.stopPropagation(); fn(); };   // a click inside a month that does not open it
const monthAdd = (cls, year, m) => el("button", { class: cls, onclick: inner(() => openCreate({ y: year, m })) }, "+ Thêm mới");
const monthMore = (cls, year, m, d) => d.more ? el("button", { class: cls, onclick: inner(() => openList("month", new Date(year, m, 1))) }, `${d.more} công việc khác`) : null;

function menuMonth(year, m) {
  const d = monthData(year, m);
  return monthSection("menu-row", year, m, d,
    el("div", {},
      el("span", { class: "menu-name" }, MONTHS[m]),
      d.current ? el("span", { class: "tag fill" }, "Tháng này") : null,
      d.late ? el("span", { class: "tag" }, `${d.late} trễ hạn`) : null),
    el("span", { class: "menu-count", title: "Đã xong / tổng số" }, d.total ? `${d.done}/${d.total}` : ""),
    el("div", { class: "menu-items" },
      el("ul", {}, d.tasks.map((t) => el("li", {
        class: "menu-task" + (t.done ? " done" : ""), style: `--c:${catById(t.cat).color}`, title: `${t.text} · ${statusOf(t).label}`,
        onclick: inner(() => openDetail(t)),
      }, statusIcon(t), el("div", {}, el("b", {}, t.text), el("small", {}, [catById(t.cat).name, t.location].filter(Boolean).join(", ")))))),
      d.noMatch ? el("div", { class: "menu-none" }, "Không có việc khớp") : null,
      monthMore("menu-more", year, m, d),
      monthAdd("menu-add", year, m)),
  );
}

function posterMonth(year, m) {
  const d = monthData(year, m);
  const art = el("div", { class: "art" });
  art.innerHTML = MONTH_ART[m];   // fixed markup of art.js, no user data
  return monthSection("poster", year, m, d,
    art,
    el("h3", {}, MONTHS[m]),
    el("p", {},
      d.current ? el("span", { class: "tag" }, "Tháng này") : null,
      d.total ? `${d.done}/${d.total} việc đã xong` : "Chưa có việc nào",
      d.late ? el("span", { class: "late" }, `${d.late} trễ hạn`) : null),
    el("ul", {}, d.tasks.map((t) => el("li", {
      class: t.done ? "done" : "", style: `--c:${catById(t.cat).color}`, title: `${t.text} · ${statusOf(t).label} · ${catById(t.cat).name}`,
      onclick: inner(() => openDetail(t)),
    }, statusIcon(t), el("span", {}, t.text), el("i", { role: "img", "aria-label": catById(t.cat).name })))),
    d.noMatch ? el("div", { class: "none" }, "Không có việc khớp") : null,
    el("div", { class: "foot" }, monthAdd("", year, m), monthMore("", year, m, d)),
  );
}

// Opens at the current month (its quarter in the menu); a redraw of the same page keeps its scroll position.
let homeShown = null;   // what the last drawn page was, once the tasks are loaded
function renderYear() {
  const year = cursor.getFullYear(), key = user && state.cats.length ? `${look}-${year}` : null;
  const old = document.querySelector(".home");
  const keep = old && key && homeShown === key ? old.scrollTop : null;
  homeShown = key;
  const home = look === "poster"
    ? el("div", { class: "home wall" }, MONTHS.map((_, m) => posterMonth(year, m)))
    : el("div", { class: "home menu" }, [0, 1, 2, 3].map((q) =>
      el("div", {}, el("h3", {}, `Quý ${q + 1}`), [0, 1, 2].map((i) => menuMonth(year, q * 3 + i)))));
  queueMicrotask(() => {   // once it is on the page
    const now = home.querySelector(".current"), target = look === "poster" ? now : now?.parentElement;
    home.scrollTop = keep ?? (target ? target.offsetTop - 20 : 0);
  });
  return home;
}

// A whole-year task in a Schedule card; clicking it opens its details.
function renderCardTask(t) {
  return el("li", {
    class: "card-task tbox" + (t.done ? " done" : ""), title: `${t.text} · ${statusOf(t).label}`,
    style: `--c:${catById(t.cat).color}`,
    onclick: (e) => { e.stopPropagation(); openDetail(t); },
  },
    statusIcon(t),
    el("span", { class: "card-task-text" }, t.text),
  );
}

// Status icons (drawn in the status colour): todo = spinner, doing = half-done ring with a tick,
// done = filled circle with a tick, delayed = filled circle with "!".
const SPINNER = Array.from({ length: 8 }, (_, i) =>
  `<line x1="12" y1="2.6" x2="12" y2="6.6" transform="rotate(${i * 45} 12 12)" stroke-opacity="${(1 - i * 0.1).toFixed(2)}"/>`).join("");
const STATUS_SVG = {
  todo: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round">${SPINNER}</svg>`,
  doing: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4">
    <path d="M12 2.5a9.5 9.5 0 0 1 0 19"/>
    <path d="M12 21.5a9.5 9.5 0 0 1 0-19" stroke-dasharray="2.3 2.5" stroke-opacity=".5"/>
    <path d="m7.9 12.1 2.9 2.9 5.4-5.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  done: `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10.5" fill="currentColor"/>
    <path d="m7.6 12.3 3 3 5.8-5.8" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  delayed: `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10.5" fill="currentColor"/>
    <path d="M12 6.6v7" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/><circle cx="12" cy="17.2" r="1.55" fill="#fff"/></svg>`,
};

function statusSvg(id) {
  const st = STATUSES.find((x) => x.id === id) || STATUSES[0];
  const span = el("span", { class: "status-icon", style: `color:${st.color}`, "aria-hidden": "true" });
  span.innerHTML = (look === "poster" ? POSTER_STATUS_SVG : STATUS_SVG)[st.id];   // fixed markup, no user data
  return span;
}

// The status icon before a task's name; a click opens a menu to change the status.
function statusIcon(t, { interactive = true } = {}) {
  const st = statusOf(t);
  if (!interactive) return statusSvg(st.id);
  const btn = el("button", {
    type: "button", class: "status-btn", title: `${st.label} · đổi trạng thái`, "aria-label": `Trạng thái: ${st.label}`,
    onmousedown: (e) => e.stopPropagation(),
    onclick: (e) => {
      e.stopPropagation();
      if (menuClosed.anchor === btn && Date.now() - menuClosed.at < 300) return;   // second click closes
      openMenu(btn, STATUSES.map((x) => ({ label: x.label, icon: statusSvg(x.id), selected: x.id === st.id })), (i) => {
        const status = STATUSES[i].id;
        if (status !== st.id) run(() => patchTask(t, { status }).catch((err) => { renderAll(); throw err; }));
      });
    },
  }, statusSvg(st.id));
  return btn;
}

// "+ Thêm mới": opens the month dialog, whose add form has every field.
function addButton(onAdd, label = "+ Thêm mới") {
  return el("button", { class: "card-add", onclick: (e) => { e.stopPropagation(); onAdd(); } }, label);
}

// ---------- Month view ----------
function renderMonthView() {
  const y = cursor.getFullYear(), m = cursor.getMonth(), key = keyOf(y, m);

  // each day lists its tasks, the timed ones with their time; a click opens the day popup
  const first = new Date(y, m, 1);
  const weeks = Math.ceil((first.getDay() + daysIn(y, m)) / 7);
  const start = weekStart(first);
  const grid = el("div", { class: "mv-grid", style: `grid-template-rows: repeat(${weeks}, minmax(150px, auto))` });

  for (let i = 0; i < weeks * 7; i++) {
    const date = addDays(start, i);
    const d = date.getDate();
    const open = () => openDay(date);
    grid.append(el("div", {
      class: "mv-cell" + (date.getMonth() !== m ? " out" : ""),
      title: "Xem chi tiết ngày", tabindex: 0,
      onclick: open,
      onkeydown: (e) => { if (e.key === "Enter" && e.target === e.currentTarget) open(); },
    },
      el("span", { class: "mv-date" + (sameDay(date, today) ? " today" : "") }, d === 1 ? `${MONTHS_SHORT[date.getMonth()]} 1` : String(d)),
      dayItems(date),
    ));
  }

  return el("div", { class: "month-view" },
    el("div", { class: "mv-weekdays" }, WEEKDAYS.map((w) => el("div", {}, w))),
    grid,
  );
}

// A Month cell's tasks: "Cả ngày" first, then by time (finished ones last). Too many collapse into an
// "x công việc khác" line that opens the day popup; "+ Thêm mới" at the bottom adds a task to that day.
function dayItems(date) {
  const tasks = tasksOnDate(date).sort((a, b) => a.done - b.done || byDayOrder(a, b));
  const cut = tasks.length > CELL_MAX_TASKS;
  return [
    ...(cut ? tasks.slice(0, CELL_MAX_TASKS - 1) : tasks).map(taskChip),
    cut ? el("button", { class: "mv-dots cell", title: `Xem tất cả ${tasks.length} việc`, onclick: (e) => { e.stopPropagation(); openDay(date); } }, `${tasks.length - (CELL_MAX_TASKS - 1)} công việc khác`) : null,
    el("button", {
      class: "cell-add", title: "Thêm việc vào ngày này",
      onclick: (e) => { e.stopPropagation(); openCreate(whenOfDate(date)); },
    }, "+ Thêm mới"),
  ];
}

// A task as a small tinted box (Month cells, the day popup's "Cả tuần" / "Cả ngày" rows), with its start
// time when it has one; a click opens its details.
function taskChip(t) {
  return el("div", {
    class: "mv-item tbox" + (t.done ? " done" : ""), style: `--c:${catById(t.cat).color}`,
    title: `${t.start ? fmtRange(...span(t)) + " · " : ""}${t.text} · ${statusOf(t).label}`,
    onclick: (e) => { e.stopPropagation(); openDetail(t); },
  }, statusIcon(t), t.start ? el("b", { class: "mv-time" }, fmtClock(toMin(t.start))) : null, el("span", {}, t.text));
}

// ---------- Day popup: one day on an hour grid ----------
// Above the hours: the week's "Cả tuần" tasks and the day's "Cả ngày" tasks (each row only when it has some).
function renderTimeGrid(days) {
  const n = days.length;
  const root = el("div", { class: "tg" + (n === 1 ? " single" : ""), style: `--days:${n}` });

  root.append(el("div", { class: "tg-head" },
    el("div", { class: "tg-tz" }, tzLabel()),
    days.map((d) => el("div", { class: "tg-dayhead" + (sameDay(d, today) ? " today" : "") },
      el("span", { class: "num" }, pad(d.getDate())), el("span", { class: "wd" }, WEEKDAYS[d.getDay()]))),
  ));

  const row = (label, tasks) => tasks.length ? el("div", { class: "tg-week" },
    el("div", { class: "tg-week-label" }, label),
    el("div", { class: "tg-week-items" }, tasks.map(taskChip)),
  ) : null;
  if (n === 1) root.append(...[
    row("Cả tuần", weekTasks(weekStart(days[0])).filter(matchesSearch).sort(byCardOrder)),
    row("Cả ngày", tasksOnDate(days[0]).filter((t) => !t.start).sort((a, b) => a.done - b.done || a.created - b.created)),
  ].filter(Boolean));

  const grid = el("div", { class: "tg-grid" },
    el("div", { class: "tg-gutter" }, Array.from({ length: 23 }, (_, i) => {
      const h = i + 1;
      return el("span", { style: `top:${h * HOUR_PX}px`, "data-min": h * 60 }, h === 12 ? "noon" : `${h % 12} ${h < 12 ? "am" : "pm"}`);
    })),
  );

  for (const d of days) {
    const col = el("div", { class: "tg-col", title: "Nhấn để thêm việc vào giờ này" });
    // click an empty slot: open the add form at that half hour
    col.addEventListener("click", (e) => {
      const y = e.clientY - col.getBoundingClientRect().top;
      const start = Math.min(Math.floor((y / HOUR_PX) * 2) * 30, 23 * 60 + 30);
      openCreate({ ...whenOfDate(d), start, end: Math.min(start + 60, DAY_END) });
    });

    for (const ev of layoutEvents(tasksOnDate(d).filter((t) => t.start))) {
      const t = ev.task;
      const top = (ev.start / 60) * HOUR_PX;
      const height = Math.max(((ev.end - ev.start) / 60) * HOUR_PX - 4, 24);
      const short = height < 56;
      col.append(el("div", {
        class: "tg-event" + (t.done ? " done" : "") + (short ? " short" : ""),
        style: `--c:${catById(t.cat).color}; top:${top + 2}px; height:${height}px;` +
          `left:calc(${(ev.col / ev.cols) * 100}% + 5px); width:calc(${100 / ev.cols}% - 10px)`,
        title: `${t.text}\n${fmtRange(ev.start, ev.end)} · ${statusOf(t).label}`,
        onclick: (e) => { e.stopPropagation(); openDetail(t); },
      },
        el("div", { class: "title" }, statusIcon(t), t.text),
        short ? null : el("div", {}, fmtClock(ev.start)),
      ));
    }

    grid.append(col);
  }

  // the "now" line runs across every day, with the time in the gutter
  if (days.some((d) => sameDay(d, new Date()))) {
    grid.append(el("div", { class: "tg-now" }), el("div", { class: "tg-now-label" }));
    placeNow(grid);
  }

  root.append(el("div", { class: "tg-body" }, grid));
  return root;
}

// Side-by-side columns for overlapping events (greedy, per cluster of overlaps).
function layoutEvents(tasks) {
  const events = tasks.map((task) => { const [start, end] = span(task); return { task, start, end }; })
    .sort((a, b) => a.start - b.start || b.end - a.end);
  let cluster = [], clusterEnd = -1;
  const flush = () => {
    const colEnds = [];
    for (const ev of cluster) {
      let i = colEnds.findIndex((end) => end <= ev.start);
      if (i < 0) { i = colEnds.length; colEnds.push(0); }
      colEnds[i] = ev.end;
      ev.col = i;
    }
    for (const ev of cluster) ev.cols = colEnds.length;
    cluster = [];
  };
  for (const ev of events) {
    if (cluster.length && ev.start >= clusterEnd) { flush(); clusterEnd = -1; }
    cluster.push(ev);
    clusterEnd = Math.max(clusterEnd, ev.end);
  }
  if (cluster.length) flush();
  return events;
}

function placeNow(grid) {
  const min = nowMin(), top = `${(min / 60) * HOUR_PX}px`;
  grid.querySelector(".tg-now").style.top = top;
  const label = grid.querySelector(".tg-now-label");
  label.style.top = top;
  label.textContent = fmtClock(min);
  // hide the hour label the time would sit on
  for (const s of grid.querySelectorAll(".tg-gutter span")) s.classList.toggle("near-now", Math.abs(Number(s.dataset.min) - min) < 20);
}

// keep the "now" line current
setInterval(() => {
  const grid = document.querySelector(".tg-grid");
  if (grid?.querySelector(".tg-now")) placeNow(grid);
}, 60_000);

// ---------- Day popup ----------
function openDay(date) {
  if (!user) return;
  dayDate = startOfDay(date);
  $("dayDlg").hidden = false;
  renderDay(true);
  $("dayClose").focus();
}

function closeDay() {
  dropFocusIn("dayDlg");
  dayDate = null;
  $("dayDlg").hidden = true;
}

function shiftDay(dir) {
  dayDate = addDays(dayDate, dir);
  renderDay(true);
}

// fresh: a new day, scrolled to the current hour (today), else an hour before its first timed task (or 7 AM);
// otherwise (a re-render after a change) the scroll position is kept
function renderDay(fresh = false) {
  if (!dayDate) return;
  const d = dayDate, box = $("dayBody");
  const prev = box.querySelector(".tg-body")?.scrollTop;
  $("dayTitle").textContent = `${WD_VI[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
  const tasks = tasksOnDate(d), done = tasks.filter((t) => t.done).length;
  $("daySub").textContent = tasks.length ? `${done}/${tasks.length} hoàn thành` : "Chưa có việc nào";
  box.replaceChildren(renderTimeGrid([d]));
  const body = box.querySelector(".tg-body");
  if (!fresh && prev != null) { body.scrollTop = prev; return; }
  const starts = tasks.filter((t) => t.start).map((t) => toMin(t.start));
  const hour = sameDay(d, new Date()) ? Math.floor(nowMin() / 60) - 2 : starts.length ? Math.floor(Math.min(...starts) / 60) - 1 : 7;
  body.scrollTop = Math.max(0, hour * HOUR_PX);
}

// ---------- Todos panel ----------
// One card: the title is a dropdown to pick a scope (this day / week / month / year); the list shows the
// tasks set on exactly that scope: today's tasks (all-day and timed), this week's "Cả tuần" tasks,
// this month's "Cả tháng" tasks or this year's "Cả năm" tasks. "+ Todo" adds a task to that scope.
const SIDE_SCOPES = [
  { id: "day", title: "Ngày này" },
  { id: "week", title: "Tuần này" },
  { id: "month", title: "Tháng này" },
  { id: "year", title: "Năm này" },
  { id: "all", title: "Tất cả" },
];
let sideScope = SIDE_SCOPES.some((x) => x.id === localStorage.getItem("sideScope")) ? localStorage.getItem("sideScope") : "week";
let sideOpen = true;
// the "Tất cả" range: { mode: "any" } | { mode: "year", year } | { mode: "days", from, to } (YYYY-MM-DD, either may be "")
let allRange = (() => {
  try { const r = JSON.parse(localStorage.getItem("allRange")); if (["any", "year", "days"].includes(r?.mode)) return r; } catch {}
  return { mode: "any" };
})();
const saveAllRange = () => localStorage.setItem("allRange", JSON.stringify(allRange));

// tasks, the label next to the title, the body of a quick add, and a "when" label per task
function sideScopeData(scope) {
  const now = startOfDay(new Date());
  const y = now.getFullYear(), m = now.getMonth();
  const order = (a, b) => a.done - b.done || byDayOrder(a, b);
  const of = (key, level) => (state.tasks[key] || []).filter((t) => levelOf(t) === level && isVisible(t)).sort(order);
  if (scope === "day") return {
    tasks: (state.tasks[keyOfDate(now)] || []).filter((t) => t.day === now.getDate() && isVisible(t)).sort(order),
    sub: `${WD_SHORT[now.getDay()]}, ${now.getDate()}/${m + 1}`,
    body: { year: y, month: m + 1, day: now.getDate() },
    when: (t) => (t.start ? fmtClock(toMin(t.start)) : "Cả ngày"),
  };
  if (scope === "week") return {
    tasks: weekTasks(weekStart(now)).sort(order),
    sub: fmtSpan(weekStart(now)),
    body: { year: y, month: m + 1, week: weekRow(now) },
  };
  if (scope === "month") return { tasks: of(keyOf(y, m), "month"), sub: MONTHS[m], body: { year: y, month: m + 1 } };
  if (scope === "all") {
    // every task, in calendar order (a whole year before its months, a month before its weeks and days);
    // a quick add goes to today
    const [lo, hi] = allBounds();
    const tasks = Object.values(state.tasks).flat().filter(isVisible)
      .filter((t) => { const [a, b] = taskBounds(t); return b >= lo && a <= hi; })
      .sort((a, b) => a.done - b.done || allOrder(a) - allOrder(b) || byDayOrder(a, b));
    return {
      tasks, sub: `${tasks.length} việc`, add: "hôm nay",
      body: { year: y, month: m + 1, day: now.getDate() },
      when: (t) => allWhen(t, y),
    };
  }
  return { tasks: of(yearKey(y), "year"), sub: String(y), body: { year: y } };
}

// The first and last day a task covers (a week row stays inside its month).
function taskBounds(t) {
  if (t.month == null) return [new Date(t.year, 0, 1), new Date(t.year, 11, 31)];
  const m = t.month - 1, first = new Date(t.year, m, 1), last = new Date(t.year, m, daysIn(t.year, m));
  if (t.day) { const d = new Date(t.year, m, t.day); return [d, d]; }
  if (!t.week) return [first, last];
  const s = monthWeekStart(t.year, m, t.week);
  return [s < first ? first : s, addDays(s, 6) > last ? last : addDays(s, 6)];
}

// The days the "Tất cả" range keeps; a task is listed when it overlaps them.
function allBounds() {
  const r = allRange, far = [new Date(-8.64e15), new Date(8.64e15)];
  if (r.mode === "year" && r.year) return [new Date(r.year, 0, 1), new Date(r.year, 11, 31)];
  if (r.mode !== "days") return far;
  let a = r.from ? parseISO(r.from) : far[0], b = r.to ? parseISO(r.to) : far[1];
  if (a > b) [a, b] = [b, a];
  return [a, b];
}

// The range row under the "Tất cả" title: Mọi lúc / Năm [year] / Khoảng ngày [from] – [to].
function allRangeBar() {
  const opt = (value, label) => el("option", { value }, label);
  const redraw = () => { saveAllRange(); renderSide(); };
  const mode = el("select", {
    class: "side-range-mode", title: "Phạm vi", "aria-label": "Phạm vi",
    onchange: (e) => {
      const y = new Date().getFullYear();
      allRange = e.target.value === "year" ? { mode: "year", year: y }
        : e.target.value === "days" ? { mode: "days", from: localISO(startOfDay(new Date())), to: "" } : { mode: "any" };
      redraw();
    },
  }, opt("any", "Mọi lúc"), opt("year", "Năm"), opt("days", "Khoảng ngày"));
  mode.value = allRange.mode;
  const parts = [mode];
  if (allRange.mode === "year") {
    const have = Object.values(state.tasks).flat().map((t) => t.year), now = new Date().getFullYear();
    const lo = Math.min(now - 1, ...have), hi = Math.max(now + 2, ...have);
    const year = el("select", {
      class: "side-range-year", title: "Năm", "aria-label": "Năm",
      onchange: (e) => { allRange.year = Number(e.target.value); redraw(); },
    }, Array.from({ length: hi - lo + 1 }, (_, i) => opt(lo + i, lo + i)));
    year.value = String(allRange.year);
    parts.push(year);
  }
  if (allRange.mode === "days") {
    const day = (key, label) => el("input", {
      type: "date", value: allRange[key] || "", title: label, "aria-label": label,
      onchange: (e) => { allRange[key] = e.target.value; redraw(); },
    });
    parts.push(el("div", { class: "side-range-days" }, day("from", "Từ ngày"), el("span", {}, "–"), day("to", "Đến ngày")));
  }
  return el("div", { class: "side-range" }, parts);
}

// a sort key for the "Tất cả" list: the first day the task covers, coarser levels first on a tie
function allOrder(t) {
  if (t.month == null) return new Date(t.year, 0, 1).getTime() / 864e5 * 4;
  const m = t.month - 1;
  const first = t.day ? new Date(t.year, m, t.day) : t.week ? monthWeekStart(t.year, m, t.week) : new Date(t.year, m, 1);
  const rank = t.day ? 3 : t.week ? 2 : 1;
  return Math.max(first, new Date(t.year, m, 1)) / 864e5 * 4 + rank;
}

// "10/12 15:00", "Tuần 6–12/12", "Tháng 12", "Năm 2027"; the year is added when it is not this year
function allWhen(t, thisYear) {
  const yr = t.year === thisYear ? "" : `/${t.year}`;
  if (t.month == null) return `Năm ${t.year}`;
  if (t.day) return `${t.day}/${t.month}${yr}` + (t.start ? ` ${fmtClock(toMin(t.start))}` : "");
  if (t.week) return `Tuần ${fmtSpan(monthWeekStart(t.year, t.month - 1, t.week))}`;
  return `Tháng ${t.month}${yr}`;
}

function renderSide() {
  const card = $("todoCard");
  if (!card) return;
  const meta = SIDE_SCOPES.find((x) => x.id === sideScope);
  const data = sideScopeData(sideScope);
  card.dataset.open = String(sideOpen);
  // the title opens a menu of the four scopes
  const picker = el("button", {
    class: "side-scope", "aria-haspopup": "listbox", title: "Chọn phạm vi",
    onmousedown: (e) => e.stopPropagation(),
    onclick: (e) => {
      e.stopPropagation();
      if (menuClosed.anchor === picker && Date.now() - menuClosed.at < 300) return;   // second click closes
      openMenu(picker, SIDE_SCOPES.map((x) => ({ label: x.title, selected: x.id === sideScope })), (i) => {
        sideScope = SIDE_SCOPES[i].id;
        localStorage.setItem("sideScope", sideScope);
        sideOpen = true;
        renderSide();
        $("todoCard").querySelector(".side-scope")?.focus();
      });
    },
  }, el("h3", {}, meta.title), el("span", { class: "chev", "aria-hidden": "true" }, "▾"));
  const head = el("div", { class: "side-card-head" },
    picker,
    el("span", { class: "sub" }, data.sub),
    el("button", {
      class: "side-toggle", "aria-expanded": String(sideOpen), title: sideOpen ? "Thu gọn" : "Mở",
      onclick: () => { sideOpen = !sideOpen; renderSide(); },
    }, sideOpen ? "−" : "+"),
  );
  if (!sideOpen) return card.replaceChildren(head);

  const input = el("input", {
    type: "text", placeholder: data.add ? "Todo hôm nay" : "Todo", maxlength: 500, "aria-label": `Thêm việc vào ${data.add || meta.title.toLowerCase()}`,
    onkeydown: (e) => {
      if (e.key === "Escape") { e.stopPropagation(); e.target.value = ""; e.target.blur(); }
      if (e.key !== "Enter" || !e.target.value.trim()) return;
      const text = e.target.value.trim();
      e.target.value = "";
      run(async () => {
        putTask(fromApi(await api("/tasks", { method: "POST", body: { text, ...data.body } })));
        renderAll();
        card.querySelector(".side-add input")?.focus();
      });
    },
  });
  card.replaceChildren(head,
    sideScope === "all" ? allRangeBar() : "",
    data.tasks.length ? el("ul", { class: "side-list" }, data.tasks.map((t) => el("li", { class: "tbox" + (t.done ? " done" : ""), style: `--c:${catById(t.cat).color}` },
      statusIcon(t),
      el("button", { class: "side-text", title: t.text, onclick: () => openDetail(t) }, t.text),
      data.when ? el("span", { class: "side-when" }, data.when(t)) : null,
    ))) : el("div", { class: "side-empty" }, sideScope === "all" && allRange.mode !== "any" ? "Không có việc nào trong khoảng này" : "Chưa có việc nào"),
    el("label", { class: "side-add" }, el("span", { class: "plus" }, "+"), input),
  );
}

function renderCats() {
  const counts = {};
  for (const list of Object.values(state.tasks)) for (const t of list) if (!t.done) counts[t.cat] = (counts[t.cat] || 0) + 1;

  $("catList").replaceChildren(...state.cats.map((c) => {
    const id = "cat-" + c.id;
    return el("li", {},
      el("input", {
        type: "checkbox", id, class: "cat-check", style: `--c:${c.color}`, checked: c.visible,
        onchange: (e) => run(async () => {
          const visible = e.target.checked;
          c.visible = visible;   // optimistic: the filter feels instant
          renderAll();
          try { await api(`/categories/${c.id}`, { method: "PATCH", body: { visible } }); }
          catch (err) { c.visible = !visible; renderAll(); throw err; }
        }),
      }),
      el("label", { for: id }, c.name),
      el("span", { class: "cat-count" }, counts[c.id] || ""),
      el("button", {
        class: "icon-btn sm cat-del", title: "Xoá danh mục", "aria-label": "Xoá danh mục",
        onclick: () => run(() => deleteCat(c)),
      }, svgX()),
    );
  }));
}

async function addCat() {
  if (!user) return;   // nothing is loaded yet: the colours in use are unknown
  const name = prompt("Tên danh mục mới:");
  if (!name || !name.trim()) return;
  state.cats.push(await api("/categories", { method: "POST", body: { name: name.trim(), color: freeColor() } }));
  renderAll();
}

async function deleteCat(cat) {
  if (state.cats.length <= 1) return toast("Cần giữ lại ít nhất một danh mục.");
  const n = Object.values(state.tasks).flat().filter((t) => t.cat === cat.id).length;
  const fallback = state.cats.find((c) => c.id !== cat.id);
  const msg = n ? `Xoá "${cat.name}"? ${n} việc sẽ được chuyển sang "${fallback.name}".` : `Xoá "${cat.name}"?`;
  if (!confirm(msg)) return;
  await api(`/categories/${cat.id}`, { method: "DELETE" });
  await loadAll();   // the server moved this category's tasks
}

// ---------- Task dialog ----------
// Two kinds, in the same popup:
//   create: the add form ("Tạo việc", "+ Thêm mới", a click on the hour grid); closes after adding
//   list:   the tasks of a year, month, week or day ("x công việc khác"), ‹ › move to the next one
// dlg = { kind: "create", when } | { kind: "list", scope: "year" | "month" | "week" | "day", date }
//
// A "when" is picked from coarse to fine: { y, m, w, day, start, end }. y (the year) is required;
// m = month 0-11, w = row of month m's calendar, day = a Date in that week, start/end = minutes.
// A part left null means "the whole" coarser period: no month = Cả năm, no week = Cả tháng,
// no day = Cả tuần, no time = Cả ngày.
const SLOT_STEP = 30;
const DAY_END = 23 * 60 + 59;
const WEEKDAYS_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const WD_SHORT = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
const WD_VI = ["Chủ nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"];
const EMPTY_WHEN = { y: null, m: null, w: null, day: null, start: null, end: null };

const whenOfDate = (date) => ({ ...EMPTY_WHEN, y: date.getFullYear(), m: date.getMonth(), w: weekRow(date), day: startOfDay(date) });

function whenOfTask(t) {
  const m = t.month == null ? null : t.month - 1;
  if (!t.day) return { ...EMPTY_WHEN, y: t.year, m, w: t.week ?? null };
  return { ...whenOfDate(new Date(t.year, m, t.day)), start: t.start ? toMin(t.start) : null, end: t.end ? toMin(t.end) : null };
}

// The API fields of a when. A day may lie in the month before or after m (a week spanning two months).
function whenToApi(w) {
  const out = { year: w.y, month: null, week: null, day: null, start_time: null, end_time: null };
  if (w.day) {
    Object.assign(out, { year: w.day.getFullYear(), month: w.day.getMonth() + 1, day: w.day.getDate() });
    if (w.start != null) {
      out.start_time = toHHMM(w.start);
      out.end_time = w.end == null ? null : toHHMM(w.end);
    }
  } else if (w.m != null) Object.assign(out, { month: w.m + 1, week: w.w });
  return out;
}

// "Cả năm 2026", "Cả tháng · February 2026", "Cả tuần · 1 – 7 February 2026", "Thứ Ba, 3/2/2026 · 9 – 10am"
function fmtW(w) {
  if (w.m == null) return `Cả năm ${w.y}`;
  if (w.w == null) return `Cả tháng · ${MONTHS[w.m]} ${w.y}`;
  if (!w.day) return `Cả tuần · ${weekLabel(monthWeekStart(w.y, w.m, w.w))}`;
  const date = `${WD_VI[w.day.getDay()]}, ${w.day.getDate()}/${w.day.getMonth() + 1}/${w.day.getFullYear()}`;
  return `${date} · ${w.start == null ? "Cả ngày" : fmtRange(w.start, w.end ?? Math.min(w.start + 60, 24 * 60))}`;
}
const fmtWhen = (t) => fmtW(whenOfTask(t));

// Short "when" of a task in list rows: "Cả năm", "Cả tháng", "Cả tuần", "Cả ngày" or "9 – 10am".
function shortWhen(t) {
  const lv = levelOf(t);
  if (lv !== "day") return { year: "Cả năm", month: "Cả tháng", week: "Cả tuần" }[lv];
  return t.start ? fmtRange(...span(t)) : "Cả ngày";
}

// The year / month / week / day / start / end selects of a form, filled from a when.
const ADD_WHEN = { year: "yearSelect", month: "monthSelect", week: "weekSelect", day: "daySelect", start: "startSelect", end: "endSelect", endWrap: "endWrap", hint: "whenHint" };
const EDIT_WHEN = { year: "dtYear", month: "dtMonth", week: "dtWeek", day: "dtDay", start: "dtStart", end: "dtEnd", endWrap: "dtEndWrap", hint: "dtWhenHint" };

function fillWhen(ids, w) {
  const opt = (value, label, extra = {}) => el("option", { value, ...extra }, label);
  const set = (id, opts, value, disabled = false) => {
    const sel = $(id);
    sel.replaceChildren(...opts);
    sel.value = value == null ? "" : String(value);
    sel.disabled = disabled;
  };
  const now = new Date().getFullYear(), shown = w.y ?? cursor.getFullYear();
  const years = [];
  for (let y = Math.min(now, shown) - 2; y <= Math.max(now, shown) + 10; y++) years.push(opt(y, y));
  set(ids.year, [...(w.y == null ? [opt("", "Chọn năm", { disabled: true })] : []), ...years], w.y);
  set(ids.month, [opt("", "Cả năm"), ...MONTHS.map((n, i) => opt(i, n))], w.m, w.y == null);

  const weeks = w.m == null ? [] : Array.from({ length: weeksIn(w.y, w.m) }, (_, i) =>
    opt(i + 1, `Tuần ${i + 1} · ${fmtSpan(monthWeekStart(w.y, w.m, i + 1))}`));
  set(ids.week, [opt("", "Cả tháng"), ...weeks], w.w, w.m == null);

  const first = w.w == null ? null : monthWeekStart(w.y, w.m, w.w);
  const days = first ? Array.from({ length: 7 }, (_, i) => {
    const d = addDays(first, i);
    return opt(i, `${WD_SHORT[d.getDay()]}, ${d.getDate()}/${d.getMonth() + 1}`);
  }) : [];
  set(ids.day, [opt("", "Cả tuần"), ...days], w.day && first ? Math.round((w.day - first) / 864e5) : null, !first);

  set(ids.start, [opt("", "Cả ngày"), ...timeOptions(-SLOT_STEP, w.start)], w.start, !w.day);
  $(ids.endWrap).hidden = w.start == null;
  if (w.start != null) {
    set(ids.end, [opt("", "Không đặt"), ...timeOptions(w.start, w.end, (min) => `${fmtClock(min)} (${fmtLength(min - w.start)})`)], w.end);
  }
  $(ids.hint).textContent = w.y == null ? "Chọn năm để tạo việc. Tháng, tuần, ngày và giờ không bắt buộc." : `→ ${fmtW(w)}`;
}

// Changing a part clears the finer parts below it (a new week has other days).
function bindWhen(ids, getWhen, refill) {
  const on = (key, fn) => $(ids[key]).addEventListener("change", (e) => {
    const w = getWhen();
    if (!w) return;
    fn(w, e.target.value === "" ? null : Number(e.target.value));
    refill();
  });
  on("year", (w, v) => Object.assign(w, { y: v, w: null, day: null, start: null, end: null }));
  on("month", (w, v) => Object.assign(w, { m: v, w: null, day: null, start: null, end: null }));
  on("week", (w, v) => Object.assign(w, { w: v, day: null, start: null, end: null }));
  on("day", (w, v) => {
    w.day = v == null ? null : addDays(monthWeekStart(w.y, w.m, w.w), v);
    if (!w.day) w.start = w.end = null;
  });
  on("start", (w, v) => {
    const length = w.start != null && w.end != null ? w.end - w.start : 60;   // keep the length
    w.start = v;
    w.end = v == null ? null : Math.min(v + length, DAY_END);
  });
  on("end", (w, v) => { w.end = v; });
}

// preset: the parts known from where it was opened (none from "Tạo việc": the user picks the time)
function openCreate(preset = {}) {
  if (!user) return;
  dlg = { kind: "create", when: { ...EMPTY_WHEN, ...preset } };
  $("overlay").hidden = false;
  $("taskInput").value = "";
  $("locationInput").value = "";
  $("noteInput").value = "";
  showMoreFields(false);
  renderDialog();
  $("taskInput").focus();
}

function openList(scope, date) {
  if (!user) return;
  dlg = { kind: "list", scope, date: startOfDay(date) };
  $("overlay").hidden = false;
  renderDialog();
  $("dlgClose").focus();
}

// Focus left in a hidden popup would swallow the keyboard shortcuts.
function dropFocusIn(id) { if ($(id).contains(document.activeElement)) document.activeElement.blur(); }

function closeDialog() {
  dropFocusIn("overlay");
  dlg = null;
  $("overlay").hidden = true;
}

// ‹ ›: the previous / next year, month, week or day of a list.
function shiftDialog(dir) {
  const d = dlg.date, y = d.getFullYear();
  dlg.date = { year: () => new Date(y + dir, 0, 1), month: () => new Date(y, d.getMonth() + dir, 1),
    week: () => addDays(d, 7 * dir), day: () => addDays(d, dir) }[dlg.scope]();
  renderDialog();
}

function listTitle() {
  const { scope, date } = dlg;
  if (scope === "year") return String(date.getFullYear());
  if (scope === "month") return `${MONTHS[date.getMonth()]} ${date.getFullYear()}`;
  if (scope === "week") return weekLabel(weekStart(date));
  return `${WEEKDAYS_LONG[date.getDay()]}, ${MONTHS[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`;
}

const fmtLength = (min) => (min < 60 ? `${min} phút` : `${+(min / 60).toFixed(2)} giờ`);

function renderDialog() {
  if (!dlg) return;
  const create = dlg.kind === "create";
  $("addForm").hidden = !create;
  $("overlay").classList.toggle("creating", create);
  for (const id of ["dlgPrev", "dlgNext", "dlgProgress", "filters", "taskList"]) $(id).hidden = create;
  $("dlgTitle").textContent = create ? "Tạo việc" : listTitle();
  if (create) {
    const catSel = $("catSelect");
    const prevCat = catSel.value;
    catSel.replaceChildren(...state.cats.map((c) => el("option", { value: c.id }, c.name)));
    if (state.cats.some((c) => c.id === prevCat)) catSel.value = prevCat;
    return fillWhen(ADD_WHEN, dlg.when);
  }

  const unit = { year: "Năm", month: "Tháng", week: "Tuần", day: "Ngày" }[dlg.scope];
  for (const [id, word] of [["dlgPrev", "trước"], ["dlgNext", "sau"]]) {
    $(id).title = `${unit} ${word}`;
    $(id).setAttribute("aria-label", `${unit} ${word}`);
  }

  const all = dialogTasks();
  const done = all.filter((t) => t.done).length;
  $("progressFill").style.width = all.length ? `${(done / all.length) * 100}%` : "0";
  $("progressText").textContent = all.length ? `${done}/${all.length} hoàn thành` : "Chưa có việc nào";

  const shown = all
    .filter((t) => filter === "all" || (filter === "done" ? t.done : !t.done))
    .filter(matchesSearch);

  const list = $("taskList");
  list.replaceChildren();
  if (!shown.length) {
    const none = `Chưa có việc nào trong ${unit.toLowerCase()} này.`;
    list.append(el("div", { class: "empty" }, el("b", {}, all.length ? "✓" : "📝"),
      all.length ? "Không có việc nào khớp bộ lọc." : none));
    return;
  }

  if (dlg.scope === "day") {
    list.append(el("div", { class: "group-title" }, "Chi tiết ngày"));
    for (const t of [...shown].sort(byDayOrder)) list.append(renderTask(t));
    return;
  }

  // the whole year / month first, then each week's "Cả tuần" tasks before that week's days
  if (dlg.scope === "week") list.append(el("div", { class: "group-title main" }, "Chi tiết tuần"));
  const groupOf = (t) => {
    const lv = levelOf(t);
    if (lv === "year") return { at: -Infinity, rank: 0, title: "Chi tiết năm" };
    if (lv === "month") return { at: -Infinity, rank: 1, title: "Chi tiết tháng" };
    if (lv === "week") {
      const s = monthWeekStart(t.year, t.month - 1, t.week);
      return { at: s.getTime(), rank: 0, title: `Cả tuần · ${fmtSpan(s)}` };
    }
    const d = new Date(t.year, t.month - 1, t.day);
    return { at: d.getTime(), rank: 1, title: `${WD_SHORT[d.getDay()]}, ${d.getDate()}/${d.getMonth() + 1}` + (sameDay(d, new Date()) ? " · Hôm nay" : "") };
  };
  const groups = new Map();
  for (const t of shown) {
    const g = groupOf(t), key = `${g.at}|${g.rank}`;
    if (!groups.has(key)) groups.set(key, { ...g, items: [] });
    groups.get(key).items.push(t);
  }
  for (const g of [...groups.values()].sort((a, b) => a.at - b.at || a.rank - b.rank)) {
    list.append(el("div", { class: "group-title" }, g.title));
    for (const t of g.items.sort(byDayOrder)) list.append(renderTask(t));
  }
}

// Visible tasks a list shows: its year's "Cả năm" tasks; everything in its month; its week's
// "Cả tuần" tasks and days; or its day.
function dialogTasks() {
  const { scope, date } = dlg;
  if (scope === "year") return (state.tasks[yearKey(date.getFullYear())] || []).filter(isVisible);
  if (scope === "month") return (state.tasks[keyOfDate(date)] || []).filter(isVisible);
  const days = scope === "week" ? Array.from({ length: 7 }, (_, i) => addDays(weekStart(date), i)) : [date];
  const dayTasks = days.flatMap((d) => (state.tasks[keyOfDate(d)] || []).filter((t) => t.day === d.getDate() && isVisible(t)));
  return scope === "week" ? [...weekTasks(weekStart(date)), ...dayTasks] : dayTasks;
}

function renderTask(t) {
  const cat = catById(t.cat);
  // clicking the name opens the task's details (view / edit)
  const text = el("button", { type: "button", class: "task-text", title: "Xem chi tiết", onclick: () => openDetail(t) },
    t.text, t.location || t.note ? el("span", { class: "task-extra" }, [t.location && `📍 ${t.location}`, t.note && "📝"].filter(Boolean).join("  ")) : null);

  // when: "Cả tháng", "Cả ngày", "9 – 10am"…; it is changed in the task's details
  const when = el("button", {
    type: "button", class: "task-when", title: "Đổi thời gian trong chi tiết việc", onclick: () => openDetail(t),
  }, shortWhen(t));

  return el("div", { class: "task" + (t.done ? " done" : ""), style: `--c:${cat.color}` },
    statusIcon(t),
    text,
    el("span", { class: "task-cat", style: `--c:${cat.color}` }, cat.name),
    when,
    el("button", {
      class: "icon-btn sm task-del", title: "Xoá", "aria-label": "Xoá",
      onclick: () => run(async () => {
        await api(`/tasks/${t.id}`, { method: "DELETE" });
        dropTask(t);
        renderAll();
      }),
    }, svgX()),
  );
}

// ---------- Task detail popup ----------
// Opens read-only; the pencil switches to a form whose changes are saved together with "Lưu".
const findTask = (id) => Object.values(state.tasks).flat().find((t) => t.id === id);
let draft = null;   // edit form values while editing: { when } (see fillWhen)

function openDetail(t) {
  if (!user) return;
  detailId = t.id;
  draft = null;
  $("detail").hidden = false;
  renderDetail();
}

function closeDetail() {
  dropFocusIn("detail");
  detailId = null;
  draft = null;
  $("detail").hidden = true;
}

// <option>s every 30 minutes from `from` (exclusive) to midnight, plus `keep` if it is off the steps.
function timeOptions(from, keep, label = (min) => fmtClock(min)) {
  const opts = [];
  for (let t = from + SLOT_STEP; t <= 24 * 60; t += SLOT_STEP) {
    if (t === 24 * 60 && from < 0) break;   // start list stops at 11:30pm
    opts.push(el("option", { value: Math.min(t, DAY_END) }, label(t)));
  }
  if (keep != null && !opts.some((o) => Number(o.value) === keep)) opts.push(el("option", { value: keep }, label(keep)));
  return opts.sort((a, b) => Number(a.value) - Number(b.value));
}

function renderDetail() {
  if (!detailId) return;
  const t = findTask(detailId);
  if (!t) return closeDetail();
  const cat = catById(t.cat);
  const editing = draft != null;
  $("dtEdit").hidden = editing;
  $("dtView").hidden = editing;
  $("dtForm").hidden = !editing;
  // the header shows the task name; while editing, the name moves into the form
  $("dtTitle").textContent = editing ? "Sửa việc" : t.text;
  $("dtTitle").classList.toggle("done", !editing && t.done);
  $("dtTitle").title = t.text;
  if (editing) return fillWhen(EDIT_WHEN, draft.when);

  $("dtStatus").replaceChildren(el("span", { class: "detail-status" }, statusIcon(t, { interactive: false }), statusOf(t).label));
  $("dtWhen").textContent = fmtWhen(t);
  $("dtCatView").replaceChildren(el("span", { class: "detail-chip", style: `--c:${cat.color}` }, cat.name));
  const orEmpty = (v) => v || el("span", { class: "detail-empty" }, "Chưa có");
  $("dtLocationView").replaceChildren(orEmpty(t.location));
  $("dtNoteView").replaceChildren(orEmpty(t.note));
  $("dtCreated").textContent = new Date(t.created).toLocaleString("vi-VN");
}

function startEdit() {
  const t = findTask(detailId);
  if (!t) return;
  draft = { when: whenOfTask(t) };
  $("dtText").value = t.text;
  $("dtStatusSel").replaceChildren(...STATUSES.map((st) => el("option", { value: st.id }, st.label)));
  $("dtStatusSel").value = statusOf(t).id;
  paintStatusSel();
  $("dtLocation").value = t.location || "";
  $("dtNote").value = t.note || "";
  const catSel = $("dtCat");
  catSel.replaceChildren(...(t.cat ? [] : [el("option", { value: "" }, "Không có")]),
    ...state.cats.map((c) => el("option", { value: c.id }, c.name)));
  catSel.value = t.cat || "";
  renderDetail();
  $("dtText").focus();
}

// the status select shows its colour as a dot
function paintStatusSel() {
  $("dtStatusDot").replaceChildren(statusSvg($("dtStatusSel").value));
}
$("dtStatusSel").addEventListener("change", paintStatusSel);
$("dtEdit").onclick = startEdit;
$("dtCancel").onclick = () => { draft = null; renderDetail(); };
$("dtClose").onclick = closeDetail;
$("detail").addEventListener("mousedown", (e) => { if (e.target === e.currentTarget) closeDetail(); });
bindWhen(EDIT_WHEN, () => draft?.when, () => fillWhen(EDIT_WHEN, draft.when));

$("dtForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const t = findTask(detailId);
  if (!t) return;
  const text = $("dtText").value.trim();
  if (!text) return toast("Tên việc không được để trống");
  const next = {
    text,
    status: $("dtStatusSel").value,
    category_id: $("dtCat").value || null,
    location: $("dtLocation").value.trim() || null,
    note: $("dtNote").value.trim() || null,
  };
  const now = { text: t.text, status: statusOf(t).id, category_id: t.cat, location: t.location, note: t.note };
  // send only what changed; the time goes as a whole (year … end_time) when any part of it changed
  const changes = Object.fromEntries(Object.entries(next).filter(([k, v]) => v !== now[k]));
  if (changes.category_id === null) delete changes.category_id;   // "Không có" stays as it is
  const when = whenToApi(draft.when), was = whenToApi(whenOfTask(t));
  if (Object.keys(when).some((k) => when[k] !== was[k])) Object.assign(changes, when);
  run(async () => {
    if (Object.keys(changes).length) await patchTask(t, changes);
    draft = null;
    renderDetail();
  });
});

$("dtDelete").onclick = () => run(async () => {
  const t = findTask(detailId);
  if (!t || !confirm(`Xoá "${t.text}"?`)) return;
  await api(`/tasks/${t.id}`, { method: "DELETE" });
  dropTask(t);
  closeDetail();
  renderAll();
});

function svgX() {
  const ns = "http://www.w3.org/2000/svg";
  const s = document.createElementNS(ns, "svg");
  s.setAttribute("viewBox", "0 0 24 24");
  const p = document.createElementNS(ns, "path");
  p.setAttribute("d", "M19 6.4 17.6 5 12 10.6 6.4 5 5 6.4 10.6 12 5 17.6 6.4 19 12 13.4 17.6 19 19 17.6 13.4 12z");
  s.append(p);
  return s;
}

function renderAll() {
  renderMain();
  renderChat();
  renderSide();
  renderCats();
  renderNotes();
  renderDay();
  renderDialog();
  renderDetail();
}

// ---------- Events ----------
$("logoDay").textContent = today.getDate();
// the Todos panel: hidden by a class on wide screens, shown as an overlay on narrow ones
function toggleSide() {
  const narrow = matchMedia("(max-width: 1100px)").matches;
  $("app").classList.toggle(narrow ? "side-open" : "no-side");
}
$("menuBtn").onclick = toggleSide;
$("railToggle").onclick = toggleSide;
function goToday() { cursor = startOfDay(new Date()); renderViewMenu(); renderMain(); }
$("todayTile").onclick = goToday;
$("importBtn").onclick = () => openImport();
$("railCreate").onclick = () => openCreate();
$("topCreate").onclick = () => openCreate();
$("shortcutsBtn").onclick = (e) => {
  e.stopPropagation();
  const open = $("shortcutsPop").hidden;
  $("shortcutsPop").hidden = !open;
  $("shortcutsBtn").setAttribute("aria-expanded", String(open));
};
$("prevBtn").onclick = () => shift(-1);
$("nextBtn").onclick = () => shift(1);
$("viewBtn").onclick = (e) => { e.stopPropagation(); toggleViewMenu(); };
$("addCatBtn").onclick = () => run(addCat);
$("createBtn").onclick = () => openCreate();

$("searchInput").addEventListener("input", (e) => { search = e.target.value.trim().toLowerCase(); renderMain(); renderDialog(); });

$("dlgClose").onclick = closeDialog;
$("dayClose").onclick = closeDay;
$("dayPrev").onclick = () => shiftDay(-1);
$("dayNext").onclick = () => shiftDay(1);
$("dayAdd").onclick = () => openCreate(whenOfDate(dayDate));
$("dayDlg").addEventListener("mousedown", (e) => { if (e.target === e.currentTarget) closeDay(); });
$("dlgPrev").onclick = () => shiftDialog(-1);
$("dlgNext").onclick = () => shiftDialog(1);
$("overlay").addEventListener("mousedown", (e) => { if (e.target === e.currentTarget) closeDialog(); });
bindWhen(ADD_WHEN, () => dlg?.when, () => fillWhen(ADD_WHEN, dlg.when));
$("addCancel").onclick = closeDialog;

// adds the task and closes the popup
$("addForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const text = $("taskInput").value.trim();
  if (!text) return;
  const w = dlg.when;
  if (w.y == null) return toast("Hãy chọn năm");
  run(async () => {
    const t = await api("/tasks", {
      method: "POST",
      body: {
        text, ...whenToApi(w),
        category_id: $("catSelect").value || null,
        location: $("locationInput").value.trim() || null,
        note: $("noteInput").value.trim() || null,
      },
    });
    putTask(fromApi(t));
    closeDialog();
    renderAll();
  });
});

// "+ Địa điểm, ghi chú": shows the optional fields of the add form
function showMoreFields(open) {
  $("moreFields").hidden = !open;
  $("moreBtn").setAttribute("aria-expanded", String(open));
  $("moreBtn").textContent = open ? "Ẩn bớt" : "+ Địa điểm, ghi chú";
}
$("moreBtn").onclick = () => showMoreFields($("moreFields").hidden);

$("filters").addEventListener("click", (e) => {
  const f = e.target.dataset.filter;
  if (!f) return;
  filter = f;
  for (const b of $("filters").querySelectorAll("[data-filter]")) b.classList.toggle("active", b.dataset.filter === f);
  renderDialog();
});

$("clearDone").onclick = () => run(async () => {
  const hit = dialogTasks().filter((t) => t.done);
  if (!hit.length || !confirm(`Xoá ${hit.length} việc đã hoàn thành?`)) return;
  await Promise.all(hit.map((t) => api(`/tasks/${t.id}`, { method: "DELETE" })));
  hit.forEach(dropTask);
  renderAll();
});

document.addEventListener("keydown", (e) => {
  if (!user) return;
  if (detailId) {
    if (e.key === "Escape") { if (draft) $("dtCancel").click(); else closeDetail(); }
    return;
  }
  if (dlg) {
    if (e.key === "Escape") closeDialog();
    return;
  }
  if (dayDate) {
    const typing = /INPUT|SELECT|TEXTAREA/.test(e.target.tagName);
    if (e.key === "Escape") closeDay();
    else if (!typing && e.key === "ArrowLeft") shiftDay(-1);
    else if (!typing && e.key === "ArrowRight") shiftDay(1);
    else if (!typing && e.key === "n") { e.preventDefault(); openCreate(whenOfDate(dayDate)); }
    return;
  }
  if (!$("importDlg").hidden) {
    if (e.key === "Escape" && imp?.editing) { imp.editing = null; renderImport(); }
    else if (e.key === "Escape") closeImport();
    return;
  }
  if (!$("exportDlg").hidden) {
    if (e.key === "Escape") closeExport();
    return;
  }
  if (e.key === "Escape" && !$("chat").hidden) return toggleChat(false);
  if (e.key === "Escape" && !$("notif").hidden) return toggleNotif(false);
  if (e.key === "Escape" && !$("overduePop").hidden) { $("overduePop").hidden = true; return; }
  const typing = /INPUT|SELECT|TEXTAREA/.test(e.target.tagName) || e.target.isContentEditable;
  if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === "ArrowLeft") shift(-1);
  if (e.key === "ArrowRight") shift(1);
  if (e.key === "Escape") { toggleViewMenu(false); $("shortcutsPop").hidden = true; }
  if (e.key === "n") { e.preventDefault(); openCreate(); return; }
  if (e.key === "e") { e.preventDefault(); openExport(); return; }
  if (e.key === "i") { e.preventDefault(); toggleChat(); return; }
  if (e.key === "b") { e.preventDefault(); toggleNotif(); return; }
  if (e.key === "g") { switchLook(); return; }
  if (e.key === "t") goToday();
  const v = VIEWS.find((x) => x.key === e.key);
  if (v) setView(v.id);
});

// ---------- Import ----------
// A spreadsheet (Excel / CSV upload or a Google Sheets link) goes to the server, Gemini pulls out the
// activities; the user reviews them here, then they are created at once and the week of the first one shows.
let imp = null;   // { trip, items: [{ name, date, start, end, location, cost, note, on }], seq }

const localISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseISO = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };

function openImport() {
  if (!user) return;
  imp = null;
  $("impFile").value = "";
  $("impUrl").value = "";
  importStep("pick");
  $("importDlg").hidden = false;
}

function closeImport() {
  dropFocusIn("importDlg");
  if (imp) imp.seq = -1;   // a reply still on its way is dropped
  imp = null;
  $("importDlg").hidden = true;
}

function importStep(step) {
  $("impPick").hidden = step !== "pick";
  $("impBusy").hidden = step !== "busy";
  $("impReview").hidden = step !== "review";
}

let importSeq = 0;
async function readSheet({ file, url }) {
  const form = new FormData();
  if (file) form.append("file", file);
  else form.append("url", url);
  form.append("today", localISO(new Date()));
  const seq = ++importSeq;
  imp = { seq };
  $("impBusyText").textContent = `Gemini đang đọc ${file ? `“${file.name}”` : "sheet"}…`;
  importStep("busy");
  try {
    const res = await fetch("/api/import/parse", { method: "POST", credentials: "same-origin", body: form });
    const data = await res.json().catch(() => null);
    if (imp?.seq !== seq) return;   // closed or restarted meanwhile
    if (!res.ok) {
      if (res.status === 401) { closeImport(); return showAuth(); }
      const d = data?.detail;
      throw new Error(typeof d === "string" ? d : "Không đọc được sheet");
    }
    if (!data.items.length) throw new Error("Không tìm thấy hoạt động nào có ngày trong sheet");
    startReview(data, seq);
    importStep("review");
  } catch (e) {
    if (imp?.seq !== seq) return;
    importStep("pick");
    toast(e.message || "Không đọc được sheet");
  }
}

function importWhen(x) {
  const d = parseISO(x.date);
  const day = `${WD_SHORT[d.getDay()]}, ${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}`;
  const time = x.start ? (x.end ? `${x.start} – ${x.end}` : x.start) : "Cả ngày";
  return [day, time];
}

const NEW_CAT = "__new";
// a colour no category uses yet
function freeColor() {
  const used = new Set(state.cats.map((c) => c.color.toLowerCase()));
  return PALETTE.find((p) => !used.has(p)) || PALETTE[state.cats.length % PALETTE.length];
}

// first render of a result: a new category named by Gemini, or the existing one with that name
function startReview(data, seq) {
  const same = state.cats.find((c) => c.name.trim().toLowerCase() === data.category.trim().toLowerCase());
  imp = { seq, trip: data.trip, skipped: data.skipped, truncated: data.truncated, editing: null,
    items: data.items.map((x) => ({ ...x, on: true })),
    cat: same ? same.id : NEW_CAT, catName: data.category, catColor: freeColor() };
  $("impCatName").value = imp.catName;
  renderImport();
}

function renderImport() {
  const items = imp.items, chosen = items.filter((x) => x.on).length;
  $("impTitle").textContent = imp.trip || "Import lịch trình";
  $("impCount").textContent = `Đã chọn ${chosen}/${items.length} việc`;
  $("impAll").checked = chosen === items.length;
  $("impAll").indeterminate = chosen > 0 && chosen < items.length;
  $("impSave").textContent = chosen ? `Thêm ${chosen} việc vào lịch` : "Thêm vào lịch";
  $("impSave").disabled = !chosen;

  $("impCat").replaceChildren(
    el("option", { value: NEW_CAT }, "＋ Tạo danh mục mới"),
    ...state.cats.map((c) => el("option", { value: c.id }, c.name)),
    el("option", { value: "" }, "Không danh mục"));
  $("impCat").value = imp.cat;
  $("impCatNew").hidden = imp.cat !== NEW_CAT;
  $("impCatDot").style.background = imp.catColor;

  const warn = [];
  if (imp.skipped) warn.push(`Bỏ qua ${imp.skipped} mục không rõ ngày.`);
  if (imp.truncated) warn.push("Sheet dài nên chỉ phần đầu được đọc.");
  $("impWarn").hidden = !warn.length;
  $("impWarn").textContent = warn.join(" ");

  let lastDate = null;
  $("impList").replaceChildren(...items.flatMap((x, i) => {
    const head = x.date !== lastDate ? el("div", { class: "imp-day" }, importWhen(x)[0]) : null;
    lastDate = x.date;
    return [head, imp.editing?.i === i ? importEditor(imp.editing.draft) : importRow(x, i)].filter(Boolean);
  }));
  $("impList").querySelector(".imp-edit [data-focus]")?.focus();
}

function importRow(x, i) {
  const meta = [x.location && `📍 ${x.location}`, x.cost && `💰 ${x.cost}`].filter(Boolean).join("   ");
  return el("div", { class: "imp-item" + (x.on ? "" : " off") },
    el("input", { type: "checkbox", checked: x.on, "aria-label": "Chọn việc này",
      onchange: (e) => { x.on = e.target.checked; renderImport(); } }),
    el("span", { class: "imp-time" }, importWhen(x)[1]),
    el("div", { class: "imp-body", onclick: () => editImportItem(i) },
      el("div", { class: "imp-name" }, x.name),
      meta ? el("div", { class: "imp-meta" }, meta) : null,
      x.note ? el("div", { class: "imp-note" }, x.note) : null),
    el("button", { type: "button", class: "icon-btn sm imp-pen", title: "Sửa", "aria-label": "Sửa việc này",
      onclick: () => editImportItem(i) }, "✏️"));
}

// all fields of one item; "Xong" keeps the changes, "Huỷ" drops them
function importEditor(d) {
  const field = (label, key, attrs = {}) => el("label", { class: "imp-field" + (attrs.wide ? " wide" : "") }, label,
    el(attrs.tag || "input", { type: attrs.type || "text", value: d[key] ?? "", maxlength: attrs.max, rows: attrs.rows,
      "data-focus": attrs.focus, oninput: (e) => { d[key] = e.target.value; } }, attrs.tag ? d[key] ?? "" : null));
  return el("form", { class: "imp-edit", onsubmit: (e) => { e.preventDefault(); finishImportEdit(); } },
    field("Tên việc", "name", { max: 500, wide: true, focus: true }),
    field("Ngày", "date", { type: "date" }),
    field("Bắt đầu", "start", { type: "time" }),
    field("Kết thúc", "end", { type: "time" }),
    field("Địa điểm", "location", { max: 200, wide: true }),
    field("Chi phí", "cost", { max: 100, wide: true }),
    field("Ghi chú", "note", { tag: "textarea", rows: 3, max: 4000, wide: true }),
    el("div", { class: "imp-edit-foot" },
      el("button", { type: "button", class: "text-btn", onclick: () => { imp.editing = null; renderImport(); } }, "Huỷ"),
      el("button", { type: "submit", class: "primary-btn sm" }, "Xong")));
}

function editImportItem(i) {
  if (imp.editing && !finishImportEdit()) return;
  imp.editing = { i, draft: { ...imp.items[i] } };
  renderImport();
}

// checks and keeps the open editor's changes; false when something is wrong (the editor stays open)
function finishImportEdit() {
  const { i, draft: d } = imp.editing;
  const clean = (v) => (v || "").trim() || null;
  const x = { ...d, name: (d.name || "").trim(), start: clean(d.start), end: clean(d.end),
    location: clean(d.location), cost: clean(d.cost), note: clean(d.note) };
  if (!x.name) return toast("Tên việc không được trống"), false;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(x.date || "")) return toast("Hãy chọn ngày"), false;
  if (x.end && !x.start) return toast("Cần có giờ bắt đầu"), false;
  if (x.start && x.end && x.end <= x.start) return toast("Giờ kết thúc phải sau giờ bắt đầu"), false;
  imp.items[i] = x;
  imp.editing = null;
  imp.items.sort((a, b) => (a.date + (a.start || "")).localeCompare(b.date + (b.start || "")));   // the date may have changed
  renderImport();
  return true;
}

// cost and note both go to the task's note
const importNote = (x) => [x.cost && `Chi phí: ${x.cost}`, x.note].filter(Boolean).join("\n") || null;

async function saveImport() {
  if (imp.editing && !finishImportEdit()) return;
  const chosen = imp.items.filter((x) => x.on);
  if (!chosen.length) return toast("Chưa chọn việc nào");
  const newCat = imp.cat === NEW_CAT;
  const catName = $("impCatName").value.trim();
  if (newCat && !catName) return toast("Hãy đặt tên danh mục");
  $("impSave").disabled = true;
  try {
    const res = await api("/tasks/bulk", {
      method: "POST",
      body: {
        new_category: newCat ? { name: catName, color: imp.catColor } : null,
        tasks: chosen.map((x) => {
          const [year, month, day] = x.date.split("-").map(Number);
          return { text: x.name, year, month, day, start_time: x.start, end_time: x.end,
            location: x.location, note: importNote(x), category_id: newCat ? null : imp.cat || null };
        }),
      },
    });
    if (res.category) state.cats.push(res.category);
    for (const t of res.tasks) putTask(fromApi(t));
    const first = parseISO(chosen[0].date);
    closeImport();
    renderAll();
    setView("month", first);
    openDay(first);
    toast(`Đã thêm ${res.tasks.length} việc` + (res.category ? ` vào danh mục “${res.category.name}”` : " vào lịch"));
  } finally {
    if (imp) $("impSave").disabled = false;
  }
}

$("impCat").onchange = (e) => { imp.cat = e.target.value; renderImport(); };
$("impCatName").oninput = (e) => { imp.catName = e.target.value; };
$("impFile").onchange = (e) => { const f = e.target.files[0]; if (f) readSheet({ file: f }); };
$("impUrlForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const url = $("impUrl").value.trim();
  if (!url) return toast("Hãy dán link Google Sheets");
  readSheet({ url });
});
for (const ev of ["dragenter", "dragover"]) $("impDrop").addEventListener(ev, (e) => { e.preventDefault(); $("impDrop").classList.add("drag"); });
for (const ev of ["dragleave", "drop"]) $("impDrop").addEventListener(ev, () => $("impDrop").classList.remove("drag"));
$("impDrop").addEventListener("drop", (e) => {
  e.preventDefault();
  const f = e.dataTransfer.files[0];
  if (f) readSheet({ file: f });
});
$("impAll").onchange = (e) => { for (const x of imp.items) x.on = e.target.checked; renderImport(); };
$("impBack").onclick = () => { imp = null; $("impFile").value = ""; $("impTitle").textContent = "Import lịch trình"; importStep("pick"); };
$("impSave").onclick = () => run(saveImport);
$("impClose").onclick = closeImport;
$("importDlg").addEventListener("mousedown", (e) => { if (e.target === e.currentTarget) closeImport(); });

// ---------- AI chat ----------
// Questions about the user's own schedule. The server asks Gemini, which looks tasks up through
// read-only tools; the reply streams back as server-sent events. Task names come as [[id|name]]
// and become buttons that open the task's details.
const CHAT_SUGGESTIONS = ["Hôm nay tôi có gì?", "Thêm việc họp nhóm 3h chiều mai ở phòng A", "Dời họp nhóm sang 4h chiều"];
let chat = { messages: [], busy: false };   // messages: [{ role: "user" | "model", text, error? }]

// [[id|name]] -> button, **x** -> bold; "- " lines -> a list. Built as DOM nodes, never as HTML.
function chatInline(text) {
  const out = [];
  const re = /\[\[([0-9a-f-]{36})\|([^\]]+)\]\]|\*\*([^*]+)\*\*/g;
  let last = 0, m;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    if (m[1]) {
      const t = findTask(m[1]);
      out.push(t ? el("button", { class: "chat-task", style: `--c:${catById(t.cat).color}`, title: "Xem chi tiết", onclick: () => openDetail(t) }, m[2]) : el("b", {}, m[2]));
    } else out.push(el("b", {}, m[3]));
    last = re.lastIndex;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

function chatBody(text) {
  const nodes = [];
  let list = null;
  for (const line of text.split("\n")) {
    const item = /^\s*[-*•]\s+(.*)$/.exec(line);
    if (item) {
      if (!list) nodes.push(list = el("ul"));
      list.append(el("li", {}, chatInline(item[1])));
    } else {
      list = null;
      if (line.trim()) nodes.push(el("p", {}, chatInline(line)));
    }
  }
  return nodes;
}

function renderChat() {
  const log = $("chatLog");
  if (!chat.messages.length) {
    log.replaceChildren(el("div", { class: "chat-empty" },
      el("p", {}, "Hỏi về lịch trình, hoặc nhờ mình thêm / sửa / xoá việc."),
      CHAT_SUGGESTIONS.map((q) => el("button", { class: "chat-suggest", onclick: () => sendChat(q) }, q))));
    return;
  }
  log.replaceChildren(...chat.messages.map((msg) => el("div", { class: `chat-msg ${msg.role}` + (msg.error && msg.role === "model" ? " error" : "") },
    msg.role === "user" ? msg.text : msg.text ? chatBody(msg.text) : el("span", { class: "chat-typing" }, msg.status || "Đang nghĩ…"),
    msg.ops?.length ? chatChanges(msg) : null)));
  log.scrollTop = log.scrollHeight;
}

// ---- Changes the assistant made: shown on the calendar at once, and undone with "Hoàn tác" ----
const TOOL_STATUS = { create_tasks: "Đang thêm việc…", update_tasks: "Đang sửa việc…", delete_tasks: "Đang xoá việc…" };

function showServerTask(t) {
  const old = findTask(t.id);
  if (old) dropTask(old);
  putTask(fromApi(t));
}
function forgetTask(id) {
  const old = findTask(id);
  if (old) dropTask(old);
  if (detailId === id) closeDetail();
}

// ev: { type: "created" | "updated" | "deleted", tasks: [task as the API gives it], before?: [...] }
function applyChatChange(reply, ev) {
  if (ev.type === "deleted") ev.tasks.forEach((t) => forgetTask(t.id));
  else ev.tasks.forEach(showServerTask);
  (reply.ops ||= []).push(ev);
  renderAll();
  if (detailId && !draft && ev.type === "updated" && ev.tasks.some((t) => t.id === detailId)) renderDetail();
}

function chatChanges(msg) {
  const count = (type) => msg.ops.filter((o) => o.type === type).reduce((n, o) => n + o.tasks.length, 0);
  const parts = [["created", "✓ Đã thêm"], ["updated", "✎ Đã sửa"], ["deleted", "🗑 Đã xoá"]]
    .map(([type, label]) => count(type) && `${label} ${count(type)} việc`).filter(Boolean);
  return el("div", { class: "chat-added" + (msg.undone ? " undone" : "") },
    el("span", {}, msg.undone ? "↶ Đã hoàn tác" : parts.join(" · ")),
    msg.undone ? null : el("button", { class: "chat-undo", disabled: msg.undoing, onclick: () => run(() => undoChat(msg)) },
      msg.undoing ? "Đang hoàn tác…" : "Hoàn tác"));
}

const TIME_FIELDS = ["year", "month", "week", "day", "start_time", "end_time"];
const asTaskIn = (t) => ({ text: t.text, status: t.status, location: t.location, note: t.note, category_id: t.category_id,
  ...Object.fromEntries(TIME_FIELDS.map((k) => [k, t[k]])) });

// reverts the reply's changes, newest first
async function undoChat(msg) {
  msg.undoing = true;
  renderChat();
  try {
    for (const op of [...msg.ops].reverse()) {
      if (op.type === "created") {
        for (const t of op.tasks) {
          await api(`/tasks/${t.id}`, { method: "DELETE" }).catch((e) => { if (e.status !== 404) throw e; });
          forgetTask(t.id);
        }
      } else if (op.type === "updated") {
        for (const b of [...op.before].reverse()) showServerTask(await api(`/tasks/${b.id}`, { method: "PATCH", body: asTaskIn(b) }));
      } else {
        const res = await api("/tasks/bulk", { method: "POST", body: { tasks: op.tasks.map(asTaskIn) } });
        res.tasks.forEach(showServerTask);
      }
    }
    msg.undone = true;
    toast("Đã hoàn tác");
  } finally {
    msg.undoing = false;
    renderAll();
  }
}

async function sendChat(text) {
  text = text.trim();
  if (!text || chat.busy || !user) return;
  // failed turns (and the question that failed) are not sent again
  const history = chat.messages.filter((m) => !m.error && m.text).map(({ role, text }) => ({ role, text }));
  history.push({ role: "user", text });
  const question = { role: "user", text };
  chat.messages.push(question);
  const reply = { role: "model", text: "" };
  chat.messages.push(reply);
  chat.busy = true;
  $("chatSend").disabled = true;
  renderChat();

  const now = new Date();
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 90_000);   // never leave "Đang nghĩ…" forever
  try {
    const res = await fetch("/api/chat", {
      method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, signal: abort.signal,
      body: JSON.stringify({
        messages: history.slice(-12),
        today: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`,
        now: `${now.getHours()}:${pad(now.getMinutes())}`,
      }),
    });
    if (!res.ok) {
      const d = (await res.json().catch(() => null))?.detail;
      if (res.status === 401) showAuth();
      throw new Error(typeof d === "string" ? d : "Không gửi được câu hỏi");
    }
    // server-sent events: "data: {...}\n\n"
    const reader = res.body.getReader(), decoder = new TextDecoder();
    let buf = "";
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      let cut;
      while ((cut = buf.indexOf("\n\n")) >= 0) {
        const line = buf.slice(0, cut);
        buf = buf.slice(cut + 2);
        if (!line.startsWith("data: ")) continue;
        const ev = JSON.parse(line.slice(6));
        if (ev.type === "text") reply.text += ev.text;
        else if (ev.type === "tool") reply.status = TOOL_STATUS[ev.name] || "Đang tra lịch…";
        else if (["created", "updated", "deleted"].includes(ev.type)) applyChatChange(reply, ev);
        else if (ev.type === "error") throw new Error(ev.message);
        renderChat();
      }
    }
    if (!reply.text) reply.text = "Mình chưa có câu trả lời, bạn thử hỏi lại nhé.";
  } catch (e) {
    const msg = e.name === "AbortError" ? "Trợ lý trả lời quá lâu, bạn thử lại nhé." : e.message || "Có lỗi xảy ra";
    reply.text = reply.text ? `${reply.text}\n\n${msg}` : msg;
    reply.error = question.error = true;
  } finally {
    clearTimeout(timer);
    chat.busy = false;
    $("chatSend").disabled = false;
    renderChat();
  }
}

$("chatForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const input = $("chatInput");
  if (chat.busy || !input.value.trim()) return;
  sendChat(input.value);
  input.value = "";
  input.style.height = "";
});
$("chatInput").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); $("chatForm").requestSubmit(); }
  if (e.key === "Escape") e.target.blur();
});
// grows with its text, up to a few lines
$("chatInput").addEventListener("input", (e) => {
  e.target.style.height = "";
  e.target.style.height = `${Math.min(e.target.scrollHeight, 120)}px`;
});
const sideShown = () => getComputedStyle($("sidebar")).display !== "none";

// ✦ of the rail: the chat takes the place of the Todos cards in the side panel, and back
function toggleChat(open = $("chat").hidden || !sideShown()) {
  if (!user) return;
  if (open && !sideShown()) toggleSide();   // the panel was hidden: show it
  if (open) toggleNotif(false);
  if (!open) dropFocusIn("chat");
  $("chat").hidden = !open;
  $("sidebar").classList.toggle("chatting", open || !$("notif").hidden);
  $("railChat").setAttribute("aria-expanded", String(open));
  if (open) { renderChat(); $("chatInput").focus(); }
}
$("railChat").onclick = () => toggleChat();
$("chatClose").onclick = () => toggleChat(false);
$("chatClear").onclick = () => { if (!chat.busy) { chat.messages = []; renderChat(); } };

// ---------- Notifications ----------
// Tasks past their time and not done become "Trễ hạn" on the server, which makes one notification each.
// The page asks for that check (/sync, with its local time) on load and every minute. Notifications not
// shown yet pop up in the corner once; the bell of the rail lists them all, grouped by day.
let notes = [];
const localNow = () => { const d = new Date(); return `${localISO(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}:00`; };

async function syncNotes() {
  if (!user) return;
  const res = await api("/notifications/sync", { method: "POST", body: { now: localNow() } });
  if (!user) return;
  for (const t of res.tasks) {
    const old = findTask(t.id);
    if (old) dropTask(old);
    putTask(fromApi(t));
  }
  notes = res.notifications;
  if (res.tasks.length) renderAll(); else renderNotes();
  const fresh = notes.filter((n) => !n.seen);
  if (fresh.length) {
    showOverdue(fresh);
    fresh.forEach((n) => { n.seen = true; });
    api("/notifications/seen", { method: "POST" }).catch(() => {});
  }
}
setInterval(() => { if (user) syncNotes().catch(() => {}); }, 60_000);

// "Hôm nay", "Hôm qua", "Thứ Ba, 8/12/2026"
function noteDayLabel(iso) {
  const d = parseISO(iso), now = startOfDay(new Date());
  if (sameDay(d, now)) return "Hôm nay";
  if (sameDay(d, addDays(now, -1))) return "Hôm qua";
  return `${WD_VI[d.getDay()]}, ${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}`;
}

function openNoteTask(n) {
  const t = n.task_id && findTask(n.task_id);
  if (!t) return toast("Việc này đã bị xoá");
  openDetail(t);
}

function renderNotes() {
  const badge = $("bellBadge");
  badge.hidden = !notes.length;
  badge.textContent = notes.length > 9 ? "9+" : String(notes.length);
  $("railBell").title = notes.length ? `Thông báo (${notes.length})` : "Thông báo";
  $("notifClearAll").hidden = !notes.length;
  if ($("notif").hidden) return;
  const list = $("notifList");
  if (!notes.length) return list.replaceChildren(el("div", { class: "notif-empty" }, "Không có thông báo nào"));
  const days = [...new Set(notes.map((n) => n.day))];   // newest first, as the server sends them
  list.replaceChildren(...days.flatMap((day) => [
    el("div", { class: "notif-day" }, el("span", {}, noteDayLabel(day)),
      el("button", { title: "Xoá các thông báo của ngày này", onclick: () => run(() => clearNotes(day)) }, "Xoá")),
    ...notes.filter((n) => n.day === day).map((n) => {
      const t = n.task_id && findTask(n.task_id);
      const resolved = t && t.status !== "delayed";
      return el("div", {
        class: "notif-item" + (resolved ? " resolved" : ""), tabindex: 0, title: "Xem việc",
        onclick: () => openNoteTask(n),
        onkeydown: (e) => { if (e.key === "Enter" && e.target === e.currentTarget) openNoteTask(n); },
      },
        el("i", { class: "notif-dot" }),
        el("div", { class: "notif-body" },
          el("span", { class: "notif-kind" }, resolved ? `Trễ hạn · nay: ${statusOf(t).label}` : t ? "Trễ hạn" : "Trễ hạn · việc đã xoá"),
          el("b", {}, n.text),
          el("span", {}, n.when_text)),
        el("button", {
          class: "notif-del", title: "Xoá thông báo", "aria-label": "Xoá thông báo",
          onclick: (e) => { e.stopPropagation(); run(() => deleteNote(n)); },
        }, "×"),
      );
    }),
  ]));
}

async function deleteNote(n) {
  await api(`/notifications/${n.id}`, { method: "DELETE" });
  notes = notes.filter((x) => x.id !== n.id);
  renderNotes();
}

// one day's notifications, or all of them without a day
async function clearNotes(day) {
  await api("/notifications" + (day ? `?day=${day}` : ""), { method: "DELETE" });
  notes = day ? notes.filter((n) => n.day !== day) : [];
  renderNotes();
}

function toggleNotif(open = $("notif").hidden || !sideShown()) {
  if (!user) return;
  if (open && !sideShown()) toggleSide();
  if (open) toggleChat(false);
  if (!open) dropFocusIn("notif");
  $("notif").hidden = !open;
  $("sidebar").classList.toggle("chatting", open || !$("chat").hidden);
  $("railBell").setAttribute("aria-expanded", String(open));
  if (open) { $("overduePop").hidden = true; renderNotes(); }
}
$("railBell").onclick = () => toggleNotif();
$("notifClose").onclick = () => toggleNotif(false);
$("notifClearAll").onclick = () => run(async () => {
  if (notes.length && confirm(`Xoá tất cả ${notes.length} thông báo?`)) await clearNotes();
});

// the corner popup: "Bạn đã trễ hạn N việc"
function showOverdue(fresh) {
  const shown = fresh.slice(0, 3);
  $("overdueTitle").textContent = fresh.length === 1 ? "Bạn đã trễ hạn 1 việc" : `Bạn đã trễ hạn ${fresh.length} việc`;
  $("overdueList").replaceChildren(
    ...shown.map((n) => el("li", {}, el("button", { onclick: () => { $("overduePop").hidden = true; openNoteTask(n); } },
      n.text, el("span", {}, n.when_text)))),
    ...(fresh.length > shown.length ? [el("li", { class: "more" }, `và ${fresh.length - shown.length} việc khác`)] : []),
  );
  $("overduePop").hidden = false;
}
$("overdueClose").onclick = () => { $("overduePop").hidden = true; };
$("overdueOpen").onclick = () => toggleNotif(true);

// ---------- Select menus ----------
// The native <select> list is drawn by the OS and ignores CSS, so every select opens this menu instead
// (white, purple border, black text). The <select> stays the source of truth: picking an option sets
// its value and fires "change", so the code using it does not change.
let selMenu = null;   // { anchor, menu, items, entries, active, onPick }

// A list menu under (or above) `anchor`. entries: [{ label, icon?, selected?, disabled? }]
function openMenu(anchor, entries, onPick) {
  closeSelMenu();
  const menu = el("div", { class: "sel-menu", role: "listbox" });
  const items = entries.map((en, i) => el("div", {
    class: "sel-item" + (en.selected ? " selected" : "") + (en.disabled ? " disabled" : ""),
    role: "option", "aria-selected": String(!!en.selected),
    onmousedown: (e) => e.preventDefault(),
    onclick: (e) => { e.stopPropagation(); if (!en.disabled) pickSel(i); },
    onmousemove: () => setSelActive(i),
  }, en.icon || el("span", { class: "sel-check" }, en.selected ? "✓" : ""), el("span", {}, en.label)));
  menu.append(...items);
  document.body.append(menu);
  const r = anchor.getBoundingClientRect();
  selMenu = { anchor, menu, items, entries, onPick, top: r.top, left: r.left, active: Math.max(0, entries.findIndex((en) => en.selected)) };

  // below the anchor, or above when there is no room; at least as wide as the anchor
  menu.style.minWidth = `${Math.max(r.width, 150)}px`;
  const below = innerHeight - r.bottom - 12, above = r.top - 12;
  const h = Math.min(menu.scrollHeight, 300);
  const down = below >= h || below >= above;
  menu.style.maxHeight = `${Math.max(120, Math.min(300, down ? below : above))}px`;
  menu.style.left = `${Math.max(8, Math.min(r.left, innerWidth - menu.offsetWidth - 8))}px`;
  menu.style.top = down ? `${r.bottom + 6}px` : `${r.top - 6 - menu.offsetHeight}px`;
  setSelActive(selMenu.active, true);
}

function openSelMenu(sel) {
  if (sel.disabled || !sel.options.length) return closeSelMenu();
  sel.focus();
  openMenu(sel, [...sel.options].map((o) => ({ label: o.text, selected: o.selected, disabled: o.disabled })), (i) => {
    if (sel.selectedIndex !== i) {
      sel.selectedIndex = i;
      sel.dispatchEvent(new Event("change", { bubbles: true }));
    }
  });
}

function setSelActive(i, center = false) {
  if (!selMenu) return;
  selMenu.items[selMenu.active]?.classList.remove("active");
  selMenu.active = i;
  const item = selMenu.items[i];
  item.classList.add("active");
  if (center) selMenu.menu.scrollTop = item.offsetTop - selMenu.menu.clientHeight / 2 + item.offsetHeight / 2;
  else item.scrollIntoView({ block: "nearest" });
}

function pickSel(i) {
  const { anchor, onPick } = selMenu;
  closeSelMenu();
  onPick(i);
  if (anchor.isConnected) anchor.focus();
}

let menuClosed = { anchor: null, at: 0 };   // lets a second click on the same button close its menu
function closeSelMenu() {
  if (selMenu) menuClosed = { anchor: selMenu.anchor, at: Date.now() };
  selMenu?.menu.remove();
  selMenu = null;
}

// open on click instead of the native list
document.addEventListener("mousedown", (e) => {
  const sel = e.target.closest?.("select");
  if (sel) {
    e.preventDefault();
    if (selMenu?.anchor === sel) closeSelMenu(); else openSelMenu(sel);
  } else if (selMenu && !selMenu.menu.contains(e.target)) closeSelMenu();
}, true);

// keyboard: Space / Enter / Alt+↓ opens; in the menu ↑ ↓ Home End move, Enter picks, Esc / Tab close
document.addEventListener("keydown", (e) => {
  if (selMenu) {
    const n = selMenu.items.length;
    const step = (dir) => {
      let i = selMenu.active;
      do i = (i + dir + n) % n; while (selMenu.entries[i].disabled && i !== selMenu.active);
      setSelActive(i);
    };
    if (e.key === "ArrowDown") step(1);
    else if (e.key === "ArrowUp") step(-1);
    else if (e.key === "Home") setSelActive(0);
    else if (e.key === "End") setSelActive(n - 1);
    else if (e.key === "Enter" || e.key === " ") pickSel(selMenu.active);
    else if (e.key === "Escape") { const { anchor } = selMenu; closeSelMenu(); anchor.focus(); }
    else if (e.key === "Tab") { closeSelMenu(); return; }
    else return;
    e.preventDefault();
    e.stopPropagation();
    return;
  }
  const sel = e.target.tagName === "SELECT" ? e.target : null;
  if (sel && (e.key === " " || e.key === "Enter" || (e.altKey && e.key === "ArrowDown"))) {
    e.preventDefault();
    e.stopPropagation();
    openSelMenu(sel);
  }
}, true);

// the menu is placed once, so close it when the page under it moves
addEventListener("resize", closeSelMenu);
document.addEventListener("scroll", (e) => {
  if (!selMenu || selMenu.menu.contains(e.target)) return;
  const r = selMenu.anchor.getBoundingClientRect();
  if (Math.abs(r.top - selMenu.top) > 2 || Math.abs(r.left - selMenu.left) > 2) closeSelMenu();
}, true);

// ---------- Boot ----------
// a drawing error must not stop the login check below
try { renderViewMenu(); renderAll(); } catch (e) { console.error(e); }
api("/auth/me").then(enterApp, showAuth).catch((e) => toast(e.message));
