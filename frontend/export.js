// ===== Export: a Year or Month plan as one page (16:9 or 3:4), as PDF, PNG or a saved HTML page =====
// Loaded after app.js and uses its state and helpers. For PDF and PNG the page is drawn on a canvas in the
// browser; the PDF holds that picture, so both files look the same and nothing is sent to the server.
// The HTML page is made and kept by the server (backend/app/export_html.py): its tick boxes work.

// w × h: the drawing's units; the file has twice as many pixels. pdf: page size in points.
const EXP_SIZES = {
  "16:9": { w: 1920, h: 1080, cols: 4, margin: 56, title: 50, yearFs: 19, monthFs: 16.5, pdf: [960, 540] },
  "3:4": { w: 1200, h: 1600, cols: 3, margin: 48, title: 42, yearFs: 18, monthFs: 15, pdf: [595.28, 793.71] },
};
const EXP_PIXELS = 2;
const EXP_ZOOMS = [1.15, 1.05, 0.96, 0.88, 0.8, 0.73];   // text sizes tried until every task fits
const EXP_LINES = 4;                                     // a longer task name ends with "…"
const EXP_C = {
  text: "#121212", dim: "#77777f", done: "#8b8b93", line: "#e4e4e7", card: "#fafafa",
  accent: "#b38fd3", accentText: "#8a5bb8", band: "#faf7fd",
};

let exp = { kind: "year", y: 0, m: 0, format: "pdf", ratio: "16:9" };
let expSeq = 0;

// ---------- Drawing helpers ----------
const expFont = (weight, px) => `${weight} ${px}px "Inter", system-ui, -apple-system, "Segoe UI", sans-serif`;
const expSum = (list) => list.reduce((a, b) => a + b, 0);

// `part` (0–1) of colour a over colour b, both "#rrggbb"; the same tints as .tbox in style.css
function expMix(a, b, part) {
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [x, y] = [rgb(a), rgb(b)];
  return `rgb(${x.map((v, i) => Math.round(v * part + y[i] * (1 - part))).join(",")})`;
}

function expText(ctx, text, x, y, { weight = 400, px, color = EXP_C.text, align = "left" }) {
  ctx.font = expFont(weight, px);
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.fillText(text, x, y);
  ctx.textAlign = "left";
}

function expBox(ctx, x, y, w, h, r, fill, stroke) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1; ctx.stroke(); }
}

// Breaks a text into lines, in the font set on ctx; the first line starts `indent` further in.
function expWrap(ctx, text, width, indent) {
  const fits = (s, room) => ctx.measureText(s).width <= room;
  const lines = [];
  let line = "", room = width - indent;
  const push = () => { lines.push(line); line = ""; room = width; };
  for (let word of text.trim().split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (fits(next, room)) { line = next; continue; }
    if (line || room < width) push();
    while (!fits(word, width)) {   // a word longer than a line, such as a link
      const chars = [...word];
      let n = Math.max(1, chars.length - 1);
      while (n > 1 && !fits(chars.slice(0, n).join(""), width)) n--;
      line = chars.slice(0, n).join("");
      word = chars.slice(n).join("");
      push();
    }
    line = word;
  }
  if (line) push();
  const clipped = lines.length > EXP_LINES;
  if (clipped) {
    lines.length = EXP_LINES;
    let last = lines[EXP_LINES - 1];
    while (last && !fits(last + "…", width)) last = [...last].slice(0, -1).join("");
    lines[EXP_LINES - 1] = last.trimEnd() + "…";
  }
  return { lines, clipped };
}

// A tick box in the task's colour: ticked when it is done, empty for every other status.
function expTick(ctx, done, x, y, size, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 24, size / 24);
  ctx.beginPath();
  ctx.roundRect(2.5, 2.5, 19, 19, 5);
  ctx.fillStyle = done ? color : "#fff";
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.stroke();
  if (done) {
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 2.8;
    ctx.lineCap = ctx.lineJoin = "round";
    ctx.stroke(new Path2D("m7.2 12.4 3.3 3.3 6.3-6.6"));
  }
  ctx.restore();
}

// One task as a tinted box: tick box, start time, name (wrapped).
function expTask(ctx, t, maxW, fs) {
  const px = fs * 0.55, py = fs * 0.32, icon = fs * 1.05, lead = px + icon + fs * 0.4, lh = fs * 1.3;
  const time = t.start ? fmtClock(toMin(t.start)) : "";
  ctx.font = expFont(700, fs);
  const timeW = time ? ctx.measureText(time).width + fs * 0.35 : 0;
  ctx.font = expFont(500, fs);
  const { lines, clipped } = expWrap(ctx, t.text, maxW - lead - px, timeW);
  const widths = lines.map((l, i) => ctx.measureText(l).width + (i ? 0 : timeW));
  const h = py * 2 + lines.length * lh;
  return {
    w: lead + Math.max(...widths) + px, h, clipped,
    draw(x, y, w) {
      const c = catById(t.cat).color;
      expBox(ctx, x, y, w, h, fs * 0.5, expMix(c, "#ffffff", 0.14), expMix(c, "#ffffff", 0.28));
      const color = t.done ? EXP_C.done : expMix(c, "#161616", 0.62);
      expTick(ctx, t.done, x + px, y + py + (lh - icon) / 2, icon, color);
      lines.forEach((l, i) => {
        const base = y + py + i * lh + fs * 1.01, x0 = x + lead + (i ? 0 : timeW);
        if (!i && time) expText(ctx, time, x + lead, base, { weight: 700, px: fs, color });
        expText(ctx, l, x0, base, { weight: 500, px: fs, color });
        if (t.done && l) {
          ctx.fillRect(x0, base - fs * 0.34, ctx.measureText(l).width, Math.max(1, fs * 0.07));
        }
      });
    },
  };
}

// Tasks one under the other (flow = false) or side by side in rows (flow = true), within w × maxH.
// Those that do not fit are counted in a last "+ x việc khác".
function expTasks(ctx, tasks, w, maxH, fs, flow = false) {
  const items = tasks.map((t) => expTask(ctx, t, w, fs));
  const gap = fs * 0.35;
  const more = (n) => {
    const label = `+ ${n} việc khác`;
    ctx.font = expFont(600, fs * 0.92);
    return {
      w: ctx.measureText(label).width + fs, h: fs * (flow ? 1.94 : 1.5),   // in a row: as high as a task
      draw: (x, y) => expText(ctx, label, x + fs * 0.4, y + fs * (flow ? 1.3 : 1.08), { weight: 600, px: fs * 0.92, color: EXP_C.dim }),
    };
  };
  const place = (k) => {
    const list = k < items.length ? [...items.slice(0, k), more(items.length - k)] : items;
    const spots = [];
    let x = 0, y = 0, rowH = 0;
    for (const it of list) {
      if (spots.length && (!flow || x + it.w > w)) { x = 0; y += rowH + gap; rowH = 0; }
      spots.push({ it, x, y });
      x += it.w + gap;
      rowH = Math.max(rowH, it.h);
    }
    return { spots, h: list.length ? y + rowH : 0 };
  };
  let k = items.length, placed = place(k);
  while (k > 0 && placed.h > maxH + 0.5) placed = place(--k);
  return {
    h: placed.h, cut: items.length - k, clipped: items.slice(0, k).filter((it) => it.clipped).length,
    draw: (x, y) => placed.spots.forEach((s) => s.it.draw(x + s.x, y + s.y, flow ? s.it.w : w)),
  };
}

// Splits `total` between rows: as even as the rows' needs allow. When there is not enough for all,
// the small rows keep what they need and the large ones share the rest.
function expShare(needs, total) {
  const pick = expSum(needs) > total ? Math.min : Math.max;
  let lo = 0, hi = total;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (expSum(needs.map((n) => pick(n, mid))) > total) hi = mid; else lo = mid;
  }
  return needs.map((n) => pick(n, lo));
}

// ---------- The page ----------
// Title, the "Cả năm" / "Cả tháng" tasks and the legend; returns the room left between them.
// `out` collects what is drawn and how many tasks were left out (cut) or shortened (clipped).
function expFrame(ctx, size, z, out, { title, kind, stripLabel, strip, tasks }) {
  const { w, h, margin } = size, inner = w - margin * 2, small = 15;

  out.draw.push(() => {
    const base = margin + size.title * 0.78;
    expText(ctx, title, margin, base, { weight: 700, px: size.title });
    const tw = ctx.measureText(title).width;
    expText(ctx, kind, margin + tw + 18, base, { weight: 500, px: size.title * 0.48, color: EXP_C.accentText });
    const done = tasks.filter((t) => t.done).length;
    if (tasks.length) expText(ctx, `${done}/${tasks.length} việc hoàn thành`, w - margin, base, { weight: 500, px: 19, color: EXP_C.dim, align: "right" });
  });
  let top = margin + size.title + 20;

  if (strip.length) {
    const fs = size.yearFs * z, labelW = fs * 5.2;
    const block = expTasks(ctx, strip, inner - labelW, h * 0.24, fs, true);
    out.add(block);
    const y = top;
    out.draw.push(() => {
      expText(ctx, stripLabel, margin, y + fs * 1.33, { weight: 700, px: fs, color: EXP_C.accentText });
      block.draw(margin + labelW, y);
    });
    top += block.h + 20;
  }

  // legend: the categories on this page
  const date = `Xuất ngày ${today.getDate()}/${today.getMonth() + 1}/${today.getFullYear()}`;
  ctx.font = expFont(500, small);
  const room = inner - ctx.measureText(date).width - 32;
  const cats = state.cats.filter((c) => tasks.some((t) => t.cat === c.id));
  const spots = [];
  let x = 0, row = 0;
  for (const c of cats) {
    const iw = 22 + ctx.measureText(c.name).width + 22;
    if (x && x + iw > room) { x = 0; row++; }
    spots.push({ c, x, row });
    x += iw;
  }
  const rowH = 24, legendTop = h - margin - (row + 1) * rowH;
  out.draw.push(() => {
    for (const it of spots) {
      const lx = margin + it.x, ly = legendTop + it.row * rowH;
      expBox(ctx, lx + 1, ly + 5, 14, 14, 4, it.c.color);
      expText(ctx, it.c.name, lx + 22, ly + 17, { weight: 500, px: small, color: EXP_C.dim });
    }
    expText(ctx, date, w - margin, legendTop + 17, { weight: 500, px: small, color: EXP_C.dim, align: "right" });
  });
  return { x: margin, y: top, w: inner, h: legendTop - 18 - top };
}

const expVisible = (key) => (state.tasks[key] || []).filter(isVisible);

// Year: the "Cả năm" tasks, then 12 month cards with their "Cả tháng" tasks (as in the Year view).
function expYear(ctx, size, z, out, y) {
  const goals = expVisible(yearKey(y)).sort(byCardOrder);
  const months = MONTHS.map((_, m) => expVisible(keyOf(y, m)).filter((t) => levelOf(t) === "month").sort(byCardOrder));
  const box = expFrame(ctx, size, z, out, {
    title: String(y), kind: "Kế hoạch năm", stripLabel: "Cả năm", strip: goals, tasks: [...goals, ...months.flat()],
  });

  const { cols } = size, rows = 12 / cols, gap = 16, pad = 16, fs = size.yearFs * z, head = 44;
  const cw = (box.w - gap * (cols - 1)) / cols, tw = cw - pad * 2;
  const rowOf = (r) => months.slice(r * cols, (r + 1) * cols);
  const needs = Array.from({ length: rows }, (_, r) =>
    head + pad * 2 + Math.max(...rowOf(r).map((list) => expTasks(ctx, list, tw, Infinity, fs).h)));
  const heights = expShare(needs, box.h - gap * (rows - 1));

  let cy = box.y;
  heights.forEach((ch, r) => {
    const y0 = cy;
    rowOf(r).forEach((list, i) => {
      const block = expTasks(ctx, list, tw, ch - head - pad * 2, fs);
      out.add(block);
      const x0 = box.x + i * (cw + gap);
      out.draw.push(() => {
        expBox(ctx, x0, y0, cw, ch, 18, EXP_C.card, EXP_C.line);
        expText(ctx, MONTHS[r * cols + i], x0 + pad + 2, y0 + pad + 22, { weight: 700, px: 23 });
        if (list.length) {
          expText(ctx, `${list.filter((t) => t.done).length}/${list.length}`, x0 + cw - pad - 2, y0 + pad + 21,
            { weight: 600, px: 16, color: EXP_C.dim, align: "right" });
        }
        block.draw(x0 + pad, y0 + pad + head);
      });
    });
    cy += ch + gap;
  });
}

// Month: the "Cả tháng" tasks, then the calendar; the "Cả tuần" tasks run across the top of their week.
function expMonth(ctx, size, z, out, y, m) {
  const goals = expVisible(keyOf(y, m)).filter((t) => levelOf(t) === "month").sort(byCardOrder);
  const weeks = Array.from({ length: weeksIn(y, m) }, (_, r) => {
    const sunday = monthWeekStart(y, m, r + 1);
    return {
      band: weekTasks(sunday).sort(byCardOrder),
      days: Array.from({ length: 7 }, (_, i) => {
        const date = addDays(sunday, i);
        return {
          date, out: date.getMonth() !== m,
          tasks: expVisible(keyOfDate(date)).filter((t) => t.day === date.getDate())
            .sort((a, b) => a.done - b.done || byDayOrder(a, b)),
        };
      }),
    };
  });
  const own = weeks.flatMap((w) => [...w.band, ...w.days.filter((d) => !d.out).flatMap((d) => d.tasks)]);
  const box = expFrame(ctx, size, z, out, {
    title: `${MONTHS[m]} ${y}`, kind: "Kế hoạch tháng", stripLabel: "Cả tháng", strip: goals, tasks: [...goals, ...own],
  });

  const fs = size.monthFs * z, cw = box.w / 7, pad = 7, head = 30, wd = 28, labelW = fs * 4.8;
  const bandOf = (w, maxH) => expTasks(ctx, w.band, box.w - labelW - pad * 3, maxH, fs, true);
  const bandH = (b) => (b.h ? b.h + pad * 2 : 0);
  const cellOf = (d, maxH) => expTasks(ctx, d.tasks, cw - pad * 2, maxH, fs);
  const needs = weeks.map((w) => bandH(bandOf(w, Infinity)) + head + pad * 2 + Math.max(...w.days.map((d) => cellOf(d, Infinity).h)));
  const heights = expShare(needs, box.h - wd);

  out.draw.push(() => WEEKDAYS.forEach((name, i) =>
    expText(ctx, name.toLowerCase(), box.x + i * cw + pad + 2, box.y + 16, { weight: 500, px: 16, color: EXP_C.dim })));

  let ry = box.y + wd;
  weeks.forEach((w, r) => {
    const y0 = ry, rh = heights[r];
    // a week short of room keeps most of it for its days
    const band = bandOf(w, needs[r] > rh + 0.5 ? (rh - pad * 2) * 0.35 : Infinity), bh = bandH(band);
    out.add(band);
    if (bh) {
      out.draw.push(() => {
        ctx.fillStyle = EXP_C.band;
        ctx.fillRect(box.x, y0, box.w, bh);
        expText(ctx, "Cả tuần", box.x + pad + 2, y0 + pad + fs * 1.33, { weight: 700, px: fs, color: EXP_C.accentText });
        band.draw(box.x + pad + labelW, y0 + pad);
      });
    }
    w.days.forEach((d, i) => {
      const block = cellOf(d, rh - bh - head - pad * 2);
      out.add(block);
      const x0 = box.x + i * cw;
      out.draw.push(() => {
        ctx.globalAlpha = d.out ? 0.45 : 1;
        const n = d.date.getDate();
        expText(ctx, n === 1 ? `${MONTHS_SHORT[d.date.getMonth()]} 1` : String(n), x0 + pad + 2, y0 + bh + pad + 17,
          { weight: d.out ? 500 : 700, px: 18 });
        block.draw(x0 + pad, y0 + bh + pad + head);
        ctx.globalAlpha = 1;
      });
    });
    out.draw.push(() => {   // grid lines of the row: the columns start under the band
      ctx.strokeStyle = EXP_C.line;
      ctx.lineWidth = 1;
      ctx.strokeRect(box.x, y0, box.w, rh);
      ctx.beginPath();
      for (let i = 1; i < 7; i++) { ctx.moveTo(box.x + i * cw, y0 + bh); ctx.lineTo(box.x + i * cw, y0 + rh); }
      ctx.stroke();
    });
    ry += rh;
  });
}

// Draws the plan on the canvas, with the largest text at which every task fits, with its whole name if possible.
// Returns how many tasks were left out or shortened when even the smallest is too large.
function drawExport(canvas, { kind, y, m, ratio }, pixels) {
  const size = EXP_SIZES[ratio];
  canvas.width = size.w * pixels;
  canvas.height = size.h * pixels;
  const ctx = canvas.getContext("2d");
  ctx.scale(pixels, pixels);
  let out;
  for (const z of EXP_ZOOMS) {
    const next = { draw: [], cut: 0, clipped: 0, add(b) { this.cut += b.cut; this.clipped += b.clipped; } };
    if (kind === "year") expYear(ctx, size, z, next, y); else expMonth(ctx, size, z, next, y, m);
    if (!out || out.cut || !(next.cut || next.clipped)) out = next;
    if (!next.cut && !next.clipped) break;
  }
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, size.w, size.h);
  out.draw.forEach((f) => f());
  return out;
}

// Inter comes in parts (the Vietnamese letters are one of them) that a canvas does not load by itself.
async function loadExportFont() {
  const text = Object.values(state.tasks).flat().map((t) => t.text).concat(state.cats.map((c) => c.name),
    "Kế hoạch năm tháng tuần Cả việc hoàn thành khác Xuất ngày 0123456789").join("");
  const chars = [...new Set(text)].join("");
  const load = Promise.all([500, 600, 700].map((w) => document.fonts.load(`${w} 20px Inter`, chars)));
  // offline or slow: draw with the system font
  await Promise.race([load.catch(() => {}), new Promise((r) => setTimeout(r, 3000))]);
}

// ---------- Files ----------
const canvasBlob = (canvas, type, quality) => new Promise((ok, fail) =>
  canvas.toBlob((b) => (b ? ok(b) : fail(new Error("Không tạo được ảnh"))), type, quality));

// A one-page PDF filled by a JPEG.
function pdfOfJpeg(jpeg, iw, ih, [pw, ph]) {
  const enc = new TextEncoder(), parts = [], offsets = [];
  let size = 0;
  const add = (p) => { const b = typeof p === "string" ? enc.encode(p) : p; parts.push(b); size += b.length; };
  const obj = (...body) => { offsets.push(size); add(`${offsets.length} 0 obj\n`); body.forEach(add); add("\nendobj\n"); };
  const draw = `q ${pw} 0 0 ${ph} 0 0 cm /Im0 Do Q`;
  add("%PDF-1.4\n");
  add(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));   // marks the file as binary
  obj("<< /Type /Catalog /Pages 2 0 R >>");
  obj("<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
  obj(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw} ${ph}] /Resources << /XObject << /Im0 5 0 R >> >> /Contents 4 0 R >>`);
  obj(`<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`);
  obj(`<< /Type /XObject /Subtype /Image /Width ${iw} /Height ${ih} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`,
    jpeg, "\nendstream");
  const xref = size;
  add(`xref\n0 ${offsets.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`);
  add(`trailer\n<< /Size ${offsets.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts, { type: "application/pdf" });
}

async function saveExport() {
  const o = { ...exp };
  if (o.format === "html") return saveHtml(o);
  $("expSave").disabled = true;
  try {
    await loadExportFont();
    const canvas = document.createElement("canvas");
    drawExport(canvas, o, EXP_PIXELS);
    let blob;
    if (o.format === "png") blob = await canvasBlob(canvas, "image/png");
    else {
      const jpeg = new Uint8Array(await (await canvasBlob(canvas, "image/jpeg", 0.95)).arrayBuffer());
      blob = pdfOfJpeg(jpeg, canvas.width, canvas.height, EXP_SIZES[o.ratio].pdf);
    }
    const name = `ke-hoach-${o.kind === "year" ? o.y : keyOf(o.y, o.m)}-${o.ratio.replace(":", "x")}.${o.format}`;
    const url = URL.createObjectURL(blob);
    const a = el("a", { href: url, download: name });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    toast(`Đã xuất ${name}`);
  } finally {
    $("expSave").disabled = false;
  }
}

// ---------- Saved HTML pages ----------
const htmlUrl = (x) => `/api/exports/${x.id}`;

// Saves the plan as an HTML page and opens it in a new tab.
async function saveHtml(o) {
  const tab = window.open("", "_blank");   // now, in the click: after the request a browser may block it
  $("expSave").disabled = true;
  try {
    const x = await api("/exports", {
      method: "POST",
      body: { kind: o.kind, ratio: o.ratio, year: o.y, month: o.kind === "month" ? o.m + 1 : null, today: localISO(new Date()) },
    });
    if (tab) tab.location = htmlUrl(x);
    toast("Đã lưu file HTML");
  } catch (e) {
    tab?.close();
    throw e;
  } finally {
    $("expSave").disabled = false;
  }
  await renderSaved();
}

async function renderSaved() {
  const list = await api("/exports");
  $("expSavedList").replaceChildren(...(list.length ? list.map((x) => {
    const name = `${x.month ? MONTHS[x.month - 1] + " " : ""}${x.year} · ${x.ratio}`;
    const at = new Date(x.created_at);
    return el("li", {},
      el("span", { class: "exp-saved-name" }, name, el("small", {}, `${at.getDate()}/${at.getMonth() + 1}/${at.getFullYear()} ${pad(at.getHours())}:${pad(at.getMinutes())}`)),
      el("a", { class: "text-btn", href: htmlUrl(x), target: "_blank", rel: "noopener", "aria-label": `Mở ${name}` }, "Mở"),
      el("a", { class: "text-btn", href: htmlUrl(x) + "?download=true", download: "", "aria-label": `Tải về ${name}` }, "Tải về"),
      el("button", {
        type: "button", class: "text-btn", "aria-label": `Xoá ${name}`,
        onclick: () => run(async () => {
          if (!confirm(`Xoá file HTML “${name}”? Các dấu tích trong file cũng mất.`)) return;
          await api(`/exports/${x.id}`, { method: "DELETE" });
          await renderSaved();
        }),
      }, "Xoá"),
    );
  }) : [el("li", { class: "empty" }, "Chưa có file nào")]));
}

// ---------- Dialog ----------
// Opens on the period on screen; the file type and size stay as last chosen.
function openExport() {
  if (!user) return;
  Object.assign(exp, { kind: view === "month" ? "month" : "year", y: cursor.getFullYear(), m: cursor.getMonth() });
  const years = new Set([exp.y]);
  for (let y = today.getFullYear() - 5; y <= today.getFullYear() + 10; y++) years.add(y);
  for (const [key, list] of Object.entries(state.tasks)) if (list.length) years.add(Number(key.split("-")[0]));
  $("expYear").replaceChildren(...[...years].sort((a, b) => a - b).map((y) => el("option", { value: y }, String(y))));
  $("expMonth").replaceChildren(...MONTHS.map((name, m) => el("option", { value: m }, name)));
  $("expYear").value = exp.y;
  $("expMonth").value = exp.m;
  for (const r of $("expForm").querySelectorAll("input[type=radio]")) r.checked = exp[r.name] === r.value;
  $("exportDlg").hidden = false;
  showFormat();
  run(previewExport);
}

// What the dialog says and lists for the chosen file type.
function showFormat() {
  const html = exp.format === "html";
  $("expHint").hidden = $("expSaved").hidden = !html;
  $("expSave").textContent = html ? "Tạo trang HTML" : "Tải xuống";
  if (html) run(renderSaved);
}

function closeExport() {
  dropFocusIn("exportDlg");
  expSeq++;   // a preview still on its way is dropped
  $("exportDlg").hidden = true;
}

async function previewExport() {
  const seq = ++expSeq;
  $("expMonthWrap").hidden = exp.kind !== "month";
  await loadExportFont();
  if (seq !== expSeq) return;
  const { cut, clipped } = drawExport($("expPreview"), exp, 1);
  const notes = [
    cut && `${cut} việc không đủ chỗ, được gộp thành “+ x việc khác”`,
    clipped && `${clipped} tên việc quá dài bị rút gọn`,
  ].filter(Boolean);
  $("expWarn").textContent = notes.join("; ") + ".";
  $("expWarn").hidden = !notes.length || exp.format === "html";   // the HTML page grows with its tasks
}

$("exportBtn").onclick = openExport;
$("expClose").onclick = closeExport;
$("exportDlg").addEventListener("mousedown", (e) => { if (e.target === e.currentTarget) closeExport(); });
$("expForm").addEventListener("change", (e) => {
  if (e.target.type === "radio") exp[e.target.name] = e.target.value;
  else exp[e.target.id === "expYear" ? "y" : "m"] = Number(e.target.value);
  if (e.target.name === "format") showFormat();
  run(previewExport);
});
$("expForm").addEventListener("submit", (e) => { e.preventDefault(); run(saveExport); });
