// ===== Export: a Year or Month plan as one page (16:9 or 3:4), as PDF, PNG or a saved HTML page =====
// Loaded after app.js and uses its state and helpers. For PDF and PNG the page is drawn on a canvas in the
// browser; the PDF holds that picture, so both files look the same and nothing is sent to the server.
// Xanh and Poster (`look` in app.js) each have their own page style; Poster adds the month pictures of art.js.
// The HTML page is made and kept by the server (backend/app/export_html.py): its tick boxes work.

// w × h: the drawing's units; the file has twice as many pixels. pdf: page size in points.
// Poster only: arts = picture heights to try; side = width of the month's card beside the calendar.
const EXP_SIZES = {
  "16:9": { w: 1920, h: 1080, cols: 4, margin: 56, title: 50, yearFs: 19, monthFs: 16.5, pdf: [960, 540], arts: { year: [80, 60], month: [110, 80] }, side: 330 },
  "3:4": { w: 1200, h: 1600, cols: 3, margin: 48, title: 42, yearFs: 18, monthFs: 15, pdf: [595.28, 793.71], arts: { year: [72, 56], month: [76] } },
};
const EXP_PIXELS = 2;
const EXP_ZOOMS = [1.15, 1.05, 0.96, 0.88, 0.8, 0.73];   // text sizes tried until every task fits
const EXP_LINES = 4;                                     // a longer task name ends with "…"
const EXP_LOOKS = {
  green: {
    font: '"Inter"', title: '"Inter"', titleWeight: 700,
    page: "#ffffff", text: "#121212", dim: "#77777f", done: "#8b8b93", line: "#e4e4e7", lineW: 1, card: "#fafafa", cardR: 18,
    accentText: "#8a5bb8", band: "#faf7fd",
  },
  poster: {
    poster: true, font: '"Be Vietnam Pro"', title: '"Fraunces"', titleWeight: 900,
    page: "#fbf0ea", text: "#17110f", dim: "#66524a", done: "#66524a", line: "#17110f", lineW: 2, card: "#fffaf4", cardR: 6,
    accentText: "#b32c0d", band: "#fdeeb9", rule: "#dcc6b9", tick: "#3fa535",
  },
};
let expC = EXP_LOOKS.green;   // the style of the page being drawn

let exp = { kind: "year", y: 0, m: 0, format: "pdf", ratio: "16:9" };
let expSeq = 0;

// ---------- Drawing helpers ----------
const expFont = (weight, px) => `${weight} ${px}px ${expC.font}, system-ui, -apple-system, "Segoe UI", sans-serif`;
const expSum = (list) => list.reduce((a, b) => a + b, 0);

// `part` (0–1) of colour a over colour b, both "#rrggbb"; the same tints as .tbox in style.css
function expMix(a, b, part) {
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [x, y] = [rgb(a), rgb(b)];
  return `rgb(${x.map((v, i) => Math.round(v * part + y[i] * (1 - part))).join(",")})`;
}

function expText(ctx, text, x, y, { weight = 400, px, color = expC.text, align = "left" }) {
  ctx.font = expFont(weight, px);
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.fillText(text, x, y);
  ctx.textAlign = "left";
}

// The page's title and the month names.
const expTitleFont = (px) => `${expC.titleWeight} ${px}px ${expC.title}, ${expC.font}, system-ui, sans-serif`;
const expTitleText = (text) => (expC.poster ? text.toUpperCase() : text);
function expTitle(ctx, text, x, y, px) {
  ctx.font = expTitleFont(px);
  ctx.fillStyle = expC.text;
  ctx.fillText(expTitleText(text), x, y);
}

function expBox(ctx, x, y, w, h, r, fill, stroke, lineW = 1) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lineW; ctx.stroke(); }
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
  ctx.fillStyle = done ? expC.tick || color : "#fff";
  ctx.fill();
  ctx.strokeStyle = expC.poster ? expC.line : color;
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
// row = true: a line of a list instead, with the category as a small square at its end (the Poster cards).
function expTask(ctx, t, maxW, fs, row = false) {
  const px = row ? 2 : fs * 0.55, py = fs * (row ? 0.4 : 0.32), dot = fs * 0.66, tail = row ? dot + fs * 0.5 + 2 : px, icon = fs * 1.05, lead = px + icon + fs * 0.4, lh = fs * 1.3;
  const time = t.start ? fmtClock(toMin(t.start)) : "";
  ctx.font = expFont(700, fs);
  const timeW = time ? ctx.measureText(time).width + fs * 0.35 : 0;
  ctx.font = expFont(500, fs);
  const { lines, clipped } = expWrap(ctx, t.text, maxW - lead - tail, timeW);
  const widths = lines.map((l, i) => ctx.measureText(l).width + (i ? 0 : timeW));
  const h = py * 2 + lines.length * lh;
  return {
    w: lead + Math.max(...widths) + tail, h, clipped,
    draw(x, y, w) {
      const c = catById(t.cat).color;
      if (row) {
        ctx.fillStyle = expC.rule;
        ctx.fillRect(x, y + h - 1, w, 1);
        expBox(ctx, x + w - dot - 2, y + py + (lh - dot) / 2, dot, dot, dot * 0.25, c, expC.line, 1.5);
      } else if (expC.poster) {
        expBox(ctx, x, y, w, h, fs * 0.35, t.done ? expC.card : expMix(c, expC.card, 0.42), expC.line, 1.5);
      } else expBox(ctx, x, y, w, h, fs * 0.5, expMix(c, "#ffffff", 0.14), expMix(c, "#ffffff", 0.28));
      const color = t.done ? expC.done : expC.poster ? expC.text : expMix(c, "#161616", 0.62);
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
function expTasks(ctx, tasks, w, maxH, fs, flow = false, row = false) {
  const items = tasks.map((t) => expTask(ctx, t, w, fs, row));
  const gap = row ? 0 : fs * 0.35;
  const more = (n) => {
    const label = `+ ${n} việc khác`;
    ctx.font = expFont(600, fs * 0.92);
    return {
      w: ctx.measureText(label).width + fs, h: fs * (flow ? 1.94 : 1.5),   // in a row: as high as a task
      draw: (x, y) => expText(ctx, label, x + fs * 0.4, y + fs * (flow ? 1.3 : 1.08), { weight: 600, px: fs * 0.92, color: expC.dim }),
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

// ---------- Month pictures (Poster) ----------
// The drawings of art.js as images, loaded once. The images are as wide as the drawings' ground, which a card cuts off.
const EXP_ART = { reach: 1420, w: 3160, h: 182, main: 320 };
let expArts = null;
const loadArts = () => expArts ??= Promise.all(monthArt(EXP_ART.reach).map((svg) => new Promise((ok) => {
  const img = new Image();
  img.onload = () => ok(img);
  img.onerror = () => ok(null);   // the page is still complete without it
  const size = `xmlns="http://www.w3.org/2000/svg" width="${EXP_ART.w * 2}" height="${EXP_ART.h * 2}"`;
  img.src = "data:image/svg+xml," + encodeURIComponent(
    svg.replace(/^<svg viewBox="[^"]*"/, `<svg ${size} viewBox="${-EXP_ART.reach} 8 ${EXP_ART.w} ${EXP_ART.h}"`));
}))).then((list) => (loadArts.done = list));

// Month m's picture, standing on the bottom of the given box.
function expPicture(ctx, m, x, y, w, h) {
  const img = loadArts.done?.[m], k = Math.min(h / EXP_ART.h, w / EXP_ART.main);
  if (!img) return;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.drawImage(img, x + w / 2 - EXP_ART.w * k / 2, y + h - EXP_ART.h * k, EXP_ART.w * k, EXP_ART.h * k);
  ctx.restore();
}

// ---------- The page ----------
// Title, the "Cả năm" / "Cả tháng" tasks and the legend; returns the room left between them.
// `out` collects what is drawn and how many tasks were left out (cut) or shortened (clipped).
function expFrame(ctx, size, z, out, { title, kind, stripLabel, strip, tasks }) {
  const { w, h, margin } = size, inner = w - margin * 2;

  out.draw.push(() => {
    const base = margin + size.title * 0.78;
    expTitle(ctx, title, margin, base, size.title);
    const tw = ctx.measureText(expTitleText(title)).width;
    expText(ctx, kind, margin + tw + 18, base, { weight: 500, px: size.title * 0.48, color: expC.accentText });
    const done = tasks.filter((t) => t.done).length;
    if (tasks.length) expText(ctx, `${done}/${tasks.length} việc hoàn thành`, w - margin, base, { weight: 500, px: 19, color: expC.dim, align: "right" });
  });
  let top = margin + size.title + 20;

  if (strip.length) {
    const fs = size.yearFs * z, labelW = fs * 5.2;
    const block = expTasks(ctx, strip, inner - labelW, h * 0.24, fs, true);
    out.add(block);
    const y = top;
    out.draw.push(() => {
      expText(ctx, stripLabel, margin, y + fs * 1.33, { weight: 700, px: fs, color: expC.accentText });
      block.draw(margin + labelW, y);
    });
    top += block.h + 20;
  }
  return { x: margin, y: top, w: inner, h: expLegend(ctx, size, out, tasks) - 18 - top };
}

// The last lines of the page: its categories and the date. Returns where they start.
function expLegend(ctx, size, out, tasks) {
  const { w, h, margin } = size, inner = w - margin * 2, small = 15;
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
      expBox(ctx, lx + 1, ly + 5, 14, 14, 4, it.c.color, expC.poster && expC.line, 1.5);
      expText(ctx, it.c.name, lx + 22, ly + 17, { weight: 500, px: small, color: expC.dim });
    }
    expText(ctx, date, w - margin, legendTop + 17, { weight: 500, px: small, color: expC.dim, align: "right" });
  });
  return legendTop;
}

// Poster, 16:9: the month as a card at the left of its calendar, as on the Home page: name, "Cả tháng" tasks,
// picture. Returns the room left for the calendar.
function expSide(ctx, size, z, art, out, { y, m, strip, tasks }) {
  const { margin, side } = size, pad = 18, fs = size.yearFs * z, tw = side - pad * 2;
  const h = expLegend(ctx, size, out, tasks) - 18 - margin, head = 104, label = strip.length ? fs * 1.9 : 0;
  const block = expTasks(ctx, strip, tw, h - head - label - pad - art, fs, false, true);
  out.add(block);
  out.draw.push(() => {
    const x = margin + pad, top = margin;
    expBox(ctx, margin, top, side, h, expC.cardR, expC.card);
    let px = 50;
    do ctx.font = expTitleFont(px); while (ctx.measureText(expTitleText(MONTHS[m])).width > tw && --px > 20);
    expTitle(ctx, MONTHS[m], x, top + 58, px);
    const done = tasks.filter((t) => t.done).length;
    expText(ctx, `${y}${tasks.length ? ` · ${done}/${tasks.length} việc hoàn thành` : " · Kế hoạch tháng"}`, x, top + 86, { weight: 500, px: 18, color: expC.dim });
    if (strip.length) {
      expText(ctx, "Cả tháng", x, top + head + fs * 1.1, { weight: 700, px: fs, color: expC.accentText });
      ctx.fillStyle = expC.line;
      ctx.fillRect(x, top + head + label - 1.5, tw, 1.5);
      block.draw(x, top + head + label);
    }
    if (art) expPicture(ctx, m, margin, top + h - art, side, art);
    expBox(ctx, margin, top, side, h, expC.cardR, null, expC.line, expC.lineW);
  });
  return { x: margin + side + 24, y: margin, w: size.w - margin * 2 - side - 24, h };
}

const expVisible = (key) => (state.tasks[key] || []).filter(isVisible);

// Year: the "Cả năm" tasks, then 12 month cards with their "Cả tháng" tasks (as in the Year view).
// art: the height kept free for each card's picture (Poster). The picture grows into the room the tasks leave; with
// art = 0 only the cards with room for one have it.
function expYear(ctx, size, z, art, out, y) {
  const goals = expVisible(yearKey(y)).sort(byCardOrder);
  const months = MONTHS.map((_, m) => expVisible(keyOf(y, m)).filter((t) => levelOf(t) === "month").sort(byCardOrder));
  const box = expFrame(ctx, size, z, out, {
    title: String(y), kind: "Kế hoạch năm", stripLabel: "Cả năm", strip: goals, tasks: [...goals, ...months.flat()],
  });

  const { cols } = size, rows = 12 / cols, gap = 16, pad = 16, fs = size.yearFs * z, head = expC.poster ? 38 : 44;
  const cw = (box.w - gap * (cols - 1)) / cols, tw = cw - pad * 2;
  const rowOf = (r) => months.slice(r * cols, (r + 1) * cols);
  const blockOf = (list, maxH) => expTasks(ctx, list, tw, maxH, fs, false, expC.poster);
  const needs = Array.from({ length: rows }, (_, r) =>
    head + pad * 2 + art + Math.max(...rowOf(r).map((list) => blockOf(list, Infinity).h)));
  const heights = expShare(needs, box.h - gap * (rows - 1));

  let cy = box.y;
  heights.forEach((ch, r) => {
    const y0 = cy;
    rowOf(r).forEach((list, i) => {
      const block = blockOf(list, ch - head - pad * 2 - art);
      out.add(block);
      const x0 = box.x + i * (cw + gap);
      out.draw.push(() => {
        expBox(ctx, x0, y0, cw, ch, expC.cardR, expC.card, !expC.poster && expC.line, expC.lineW);
        expTitle(ctx, MONTHS[r * cols + i], x0 + pad + 2, y0 + pad + 22, 23);
        if (list.length) {
          expText(ctx, `${list.filter((t) => t.done).length}/${list.length}`, x0 + cw - pad - 2, y0 + pad + 21,
            { weight: 600, px: 16, color: expC.dim, align: "right" });
        }
        if (expC.poster && list.length) {
          ctx.fillStyle = expC.line;
          ctx.fillRect(x0 + pad, y0 + pad + head - 1.5, tw, 1.5);
        }
        block.draw(x0 + pad, y0 + pad + head);
        if (expC.poster) {
          const room = Math.max(art, Math.min(size.arts.year[0], ch - head - pad * 2 - block.h));
          if (room >= 45) expPicture(ctx, r * cols + i, x0, y0 + ch - room, cw, room);
          expBox(ctx, x0, y0, cw, ch, expC.cardR, null, expC.line, expC.lineW);
        }
      });
    });
    cy += ch + gap;
  });
}

// Month: the "Cả tháng" tasks, then the calendar; the "Cả tuần" tasks run across the top of their week.
// art: the height of the month's picture (Poster): in the card beside the calendar (16:9) or under the calendar (3:4).
function expMonth(ctx, size, z, art, out, y, m) {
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
  const tasks = [...goals, ...own], beside = expC.poster && size.side;
  const box = beside ? expSide(ctx, size, z, art, out, { y, m, strip: goals, tasks }) : expFrame(ctx, size, z, out, {
    title: `${MONTHS[m]} ${y}`, kind: "Kế hoạch tháng", stripLabel: "Cả tháng", strip: goals, tasks,
  });
  const foot = beside ? 0 : art;

  const fs = size.monthFs * z, cw = box.w / 7, pad = 7, head = 30, wd = 28, labelW = fs * 4.8;
  const bandOf = (w, maxH) => expTasks(ctx, w.band, box.w - labelW - pad * 3, maxH, fs, true);
  const bandH = (b) => (b.h ? b.h + pad * 2 : 0);
  const cellOf = (d, maxH) => expTasks(ctx, d.tasks, cw - pad * 2, maxH, fs);
  const needs = weeks.map((w) => bandH(bandOf(w, Infinity)) + head + pad * 2 + Math.max(...w.days.map((d) => cellOf(d, Infinity).h)));
  const heights = expShare(needs, box.h - wd - foot);

  out.draw.push(() => WEEKDAYS.forEach((name, i) =>
    expText(ctx, name.toLowerCase(), box.x + i * cw + pad + 2, box.y + 16, { weight: 500, px: 16, color: expC.dim })));

  if (expC.poster) out.draw.push(() => {
    expBox(ctx, box.x, box.y + wd, box.w, box.h - wd, 0, expC.card);
    if (foot) expPicture(ctx, m, box.x, box.y + box.h - foot, box.w, foot);
  });

  let ry = box.y + wd;
  weeks.forEach((w, r) => {
    const y0 = ry, rh = heights[r];
    // a week short of room keeps most of it for its days
    const band = bandOf(w, needs[r] > rh + 0.5 ? (rh - pad * 2) * 0.35 : Infinity), bh = bandH(band);
    out.add(band);
    if (bh) {
      out.draw.push(() => {
        ctx.fillStyle = expC.band;
        ctx.fillRect(box.x, y0, box.w, bh);
        expText(ctx, "Cả tuần", box.x + pad + 2, y0 + pad + fs * 1.33, { weight: 700, px: fs, color: expC.accentText });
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
      ctx.strokeStyle = expC.line;
      ctx.lineWidth = 1;
      ctx.strokeRect(box.x, y0, box.w, rh);
      ctx.beginPath();
      for (let i = 1; i < 7; i++) { ctx.moveTo(box.x + i * cw, y0 + bh); ctx.lineTo(box.x + i * cw, y0 + rh); }
      ctx.stroke();
    });
    ry += rh;
  });
  if (expC.poster) out.draw.push(() => expBox(ctx, box.x, box.y + wd, box.w, box.h - wd, 0, null, expC.line, expC.lineW));
}

// The text sizes and picture heights to try, best first. A smaller picture comes before very small text, and a
// page without pictures comes last.
function expTries(kind, size) {
  const plain = EXP_ZOOMS.map((z) => ({ z, art: 0 }));
  if (!expC.poster) return plain;
  const arts = size.arts[kind], big = EXP_ZOOMS.filter((z) => z >= 0.88), small = EXP_ZOOMS.filter((z) => z < 0.88);
  return [...arts.flatMap((art) => big.map((z) => ({ z, art }))), ...small.map((z) => ({ z, art: arts.at(-1) })), ...plain];
}

// Draws the plan on the canvas, with the largest text at which every task fits, with its whole name if possible.
// Returns how many tasks were left out or shortened when even the smallest is too large.
function drawExport(canvas, { kind, y, m, ratio }, pixels) {
  const size = EXP_SIZES[ratio];
  expC = EXP_LOOKS[look];
  canvas.width = size.w * pixels;
  canvas.height = size.h * pixels;
  const ctx = canvas.getContext("2d");
  ctx.scale(pixels, pixels);
  let out;
  for (const { z, art } of expTries(kind, size)) {
    const next = { art, draw: [], cut: 0, clipped: 0, add(b) { this.cut += b.cut; this.clipped += b.clipped; } };
    if (kind === "year") expYear(ctx, size, z, art, next, y); else expMonth(ctx, size, z, art, next, y, m);
    // a smaller picture has to make room for more tasks
    if (!out || (next.art === out.art ? out.cut : next.cut < out.cut) || !(next.cut || next.clipped)) out = next;
    if (!next.cut && !next.clipped) break;
  }
  ctx.fillStyle = expC.page;
  ctx.fillRect(0, 0, size.w, size.h);
  out.draw.forEach((f) => f());
  return out;
}

// The fonts come in parts (the Vietnamese letters are one of them) that a canvas does not load by itself.
async function loadExportFont() {
  const { font, title, titleWeight, poster } = EXP_LOOKS[look];
  const text = Object.values(state.tasks).flat().map((t) => t.text).concat(state.cats.map((c) => c.name),
    "Kế hoạch năm tháng tuần Cả việc hoàn thành khác Xuất ngày 0123456789").join("");
  const chars = [...new Set(text)].join("");
  const load = Promise.all([
    ...[500, 600, 700].map((w) => document.fonts.load(`${w} 20px ${font}`, chars)),
    document.fonts.load(`${titleWeight} 20px ${title}`),
    poster && loadArts(),
  ]);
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
      body: { kind: o.kind, ratio: o.ratio, year: o.y, month: o.kind === "month" ? o.m + 1 : null, today: localISO(new Date()), look },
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
