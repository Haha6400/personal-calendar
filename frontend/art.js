// ===== Drawings of the Poster mode (used by app.js) =====

// Twelve month pictures, January first: flat colour with an ink outline. Fixed markup, no user data.
const MONTH_ART = (() => {
  const R = "#ee4b23", G = "#3fa535", Y = "#f5c22b", B = "#2b62e3", S = "#8fd0f7", W = "#fffaf4", K = "#17110f", D = "#1b3a8f", T = "#c25a41";
  const p = (d, f = "none", x = "") => `<path d="${d}" fill="${f}" ${x}/>`;
  const c = (x, y, r, f) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${f}"/>`;
  const box = (x, y, w, h, f, rx = 0) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${f}"/>`;
  const at = (x, y, s, r, inner) => `<g transform="translate(${x} ${y}) rotate(${r}) scale(${s})">${inner}</g>`;
  const bg = (f) => box(-5, -5, 330, 200, f);
  const range = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join("");
  const ring = (n, fn) => range(n, (i) => `<g transform="rotate(${(360 / n) * i})">${fn(i)}</g>`);
  const cloud = (x, y, s = 1) => at(x, y, s, 0, p("M0 0H70C70-9 61-14 54-11 51-25 31-27 26-14 18-19 9-14 10-7 4-8 0-5 0 0Z", W));
  const stripes = (cols, w) => range(Math.ceil(330 / w), (i) => box(-5 + i * w, -5, w, 200, cols[i % cols.length]));
  const pine = (x, y, s, f = G) => at(x, y, s, 0, box(-5, -14, 10, 14, T) + p("M0-84 24-44H13L32-12H-32L-13-44H-24Z", f));
  const star = (r, f) => p(range(10, (i) => { const a = Math.PI * i / 5 - Math.PI / 2, q = i % 2 ? r * .42 : r; return `${i ? "L" : "M"}${(q * Math.cos(a)).toFixed(1)} ${(q * Math.sin(a)).toFixed(1)}`; }) + "Z", f);
  const waves = (y, f, off = 0) => p(`M${-40 + off} 200V${y}` + range(10, () => "q20-20 40 0") + "V200Z", f);
  const flower = (x, y, s, f, m) => at(x, y, s, 0, ring(5, () => p("M0 0C-13-8-11-25 0-26 11-25 13-8 0 0Z", f)) + c(0, 0, 5, m));
  const lantern = (x, len) => p(`M${x}-5V${len}`) + at(x, len, 1, 0, p("M-6 36V54M0 36V58M6 36V54") + `<ellipse cx="0" cy="20" rx="21" ry="18" fill="${R}"/><ellipse cx="0" cy="20" rx="9" ry="18" fill="${R}"/>` + box(-9, -2, 18, 6, Y) + box(-9, 35, 18, 6, Y));
  const scenes = [
    // January: first sunrise
    bg(Y) + at(160, 92, 1, 0, ring(12, () => p("M0 0-24-200H24Z", W))) + c(160, 88, 40, R) + p("M-10 195 74 72 158 195Z", B) + p("M162 195 246 72 330 195Z", B) + p("M74 72 48 110 62 104 74 116 88 104 100 110Z", W) + p("M246 72 220 110 234 104 246 116 260 104 272 110Z", W) + p("M60 195 160 104 260 195Z", S) + p("M160 104 134 128 148 124 160 136 172 124 186 128Z", W) + p("M-5 195V168Q160 142 325 168V195Z", G) + cloud(48, 62, .7) + cloud(222, 56, .7),
    // February: blossom branch and lanterns
    bg(S) + stripes([S, "#bfe4fa"], 33) + lantern(62, 56) + lantern(258, 56) + p("M160 140V78M160 118Q128 108 116 70M160 110Q196 100 206 62M138 106Q112 108 98 92M184 100Q212 100 224 88", "none", 'stroke-width="6" stroke-linecap="round"') + flower(160, 60, 1, Y, R) + flower(114, 62, .85, Y, R) + flower(208, 58, .85, Y, R) + flower(94, 94, .65, Y, R) + flower(228, 92, .65, Y, R) + flower(160, 98, .7, Y, R) + box(-5, 172, 330, 30, R) + p("M146 124H174V134Q202 144 194 174H126Q118 144 146 134Z", B) + p("M121 156H199M124 148H196", "none") + c(160, 163, 5, W),
    // March: tulips
    bg(B) + c(160, 92, 82, S) + cloud(70, 66, .7) + cloud(200, 58, .7) + p("M-5 195V160Q160 138 325 160V195Z", Y) + [[92, 92, .85, Y], [228, 92, .85, Y], [160, 74, 1.1, R]].map(([x, y, s, f]) => at(x, y, s, 0, p("M0 20V120", "none", `stroke-width="6"`) + p("M0 98C-34 92-38 58-32 42-14 54 0 70 0 98ZM0 98C34 92 38 58 32 42 14 54 0 70 0 98Z", G) + p("M-22-18-10-6 0-26 10-6 22-18V8Q20 28 0 28-20 28-22 8Z", f) + p("M-10-6Q-10 16 0 28M10-6Q10 16 0 28"))).join(""),
    // April: rain and an umbrella
    bg(B) + range(26, (i) => p(`M${8 + (i * 47) % 310} ${20 + (i * 61) % 150}v14`, "none", `stroke="${S}" stroke-width="4" stroke-linecap="round"`)) + cloud(52, 56, 1) + cloud(196, 50, 1) + p("M160 96V160Q160 174 174 174 186 174 186 162", "none", 'stroke-width="6" stroke-linecap="round"') + p("M160 42C104 42 70 78 66 122Q82 108 97 122 113 108 129 122 144 108 160 122 176 108 191 122 207 108 223 122 238 108 254 122C250 78 216 42 160 42Z", R) + p("M160 42Q100 66 97 122 113 108 129 122 132 70 160 42Z", Y) + p("M160 42Q220 66 223 122 207 108 191 122 188 70 160 42Z", Y) + p("M160 42V30"),
    // May: a sail at sea
    bg(S) + c(160, 78, 58, Y) + cloud(40, 74, .8) + cloud(224, 66, .8) + waves(134, B) + p("M160 26V140", "none", 'stroke-width="5"') + p("M154 34V122H92Q136 86 154 34Z", R) + p("M166 44V122H216Q184 92 166 44Z", W) + p("M176 84H192M170 104H206") + p("M94 132H226Q216 164 196 166H124Q104 164 94 132Z", T) + p("M98 146H222") + waves(162, S, 20) + waves(180, B),
    // June: lotus pond
    bg(Y) + c(160, 86, 70, R) + waves(142, B, 10) + `<ellipse cx="70" cy="166" rx="48" ry="13" fill="${G}"/><ellipse cx="250" cy="166" rx="48" ry="13" fill="${G}"/>` + at(160, 156, 1, 0, [-76, 76, -52, 52, -27, 27, 0].map((a, i) => `<g transform="rotate(${a})">${p("M0 0C-26-28-20-66 0-88 20-66 26-28 0 0Z", ["#f7a08a", "#f7a08a", W, W, "#f7a08a", "#f7a08a", W][i])}</g>`).join("")) + `<ellipse cx="160" cy="164" rx="66" ry="13" fill="${G}"/>`,
    // July: balloon over the hills
    bg(S) + cloud(44, 84, .8) + cloud(216, 104, .8) + p("M-5 195V156Q80 116 170 160T325 146V195Z", G) + p("M-5 195V178Q120 148 325 180V195Z", Y) + p("M134 104 148 138M186 104 172 138") + box(146, 136, 28, 20, T, 3) + p("M160 18C118 18 98 46 102 70 106 92 128 104 136 112H184C192 104 214 92 218 70 222 46 202 18 160 18Z", R) + p("M160 18C130 26 122 66 146 112H174C198 66 190 26 160 18Z", Y) + p("M160 18C150 40 150 80 156 112H164C170 80 170 40 160 18Z", W),
    // August: camping
    bg(D) + [[96, 54], [128, 30], [204, 34], [236, 66], [70, 88], [184, 62]].map(([x, y]) => at(x, y, .5, 0, star(13, Y))).join("") + c(160, 58, 20, W) + p("M-5 195V140Q60 96 130 138T325 128V195Z", B) + pine(48, 170, 1.05) + pine(272, 170, 1.05) + pine(84, 176, .75) + pine(236, 176, .75) + box(-5, 168, 330, 30, G) + p("M160 92 232 178H88Z", R) + p("M160 92 188 178H132Z", Y) + p("M160 92 172 178H148Z", K) + p("M160 92 154 82M160 92 166 82"),
    // September: full moon and a star lantern
    bg(B) + c(160, 90, 74, Y) + at(160, 92, 1, 0, p("M0 40V120", "none", 'stroke-width="6"') + c(0, 0, 47, S) + star(47, R) + star(22, Y)) + cloud(26, 134, 1.15) + cloud(214, 142, 1.15) + p("M-5 195V176H325V195Z", G),
    // October: autumn wood
    stripes([S, W, Y, W], 41.5) + p("M-5 195V166Q160 146 325 166V195Z", G) + [[52, 98, 34, Y], [268, 98, 34, Y], [106, 78, 38, R], [214, 78, 38, R], [160, 62, 44, "#f08a24"]].map(([x, y, r, f]) => `<ellipse cx="${x}" cy="${y}" rx="${r}" ry="${r * 1.2}" fill="${f}"/>` + p(`M${x} ${y - r * .7}V178M${x} ${y + 6}l-14-14M${x} ${y + 6}l14-14M${x} ${y + 26}l-16-16M${x} ${y + 26}l16-16`, "none", 'stroke-width="4" stroke-linecap="round"')).join(""),
    // November: rice terraces and a stilt house
    bg(S) + c(236, 58, 22, R) + cloud(56, 62, .8) + p("M-5 195V104Q80 60 160 96T325 84V195Z", G) + p("M-5 195V124Q90 84 170 116T325 108V195Z", Y) + p("M-5 195V144Q100 106 180 136T325 130V195Z", G) + p("M-5 195V162Q110 128 190 154T325 150V195Z", Y) + p("M-5 195V180Q120 150 200 172T325 170V195Z", G) + p("M138 112V136M160 112V136M182 112V136", "none", 'stroke-width="5"') + box(130, 82, 60, 32, T) + box(152, 90, 16, 24, K) + box(136, 90, 10, 10, Y) + box(174, 90, 10, 10, Y) + p("M160 42 204 86H116Z", R) + p("M160 42 146 86M160 42 174 86"),
    // December: a cabin in the snow
    bg(D) + range(22, (i) => c(10 + (i * 71) % 300, 14 + (i * 43) % 120, 2.6, W)) + pine(56, 168, 1.15) + pine(264, 168, 1.15) + pine(96, 172, .8, "#2f7f2a") + pine(224, 172, .8, "#2f7f2a") + box(186, 48, 14, 30, T) + box(118, 96, 84, 76, R) + p("M160 40 222 102H98Z", W) + p("M160 62 194 98H126Z", Y) + c(160, 86, 7, S) + p("M150 172V136Q150 126 160 126 170 126 170 136V172Z", G) + box(125, 116, 18, 20, Y) + box(177, 116, 18, 20, Y) + p("M134 116V136M125 126H143M186 116V136M177 126H195") + p("M-5 195V170Q80 156 160 172T325 166V195Z", W),
  ];
  return scenes.map((s) => `<svg viewBox="0 0 320 190" preserveAspectRatio="xMidYMax slice" aria-hidden="true"><g fill="none" stroke="${K}" stroke-width="2.5" stroke-linejoin="round">${s}</g></svg>`);
})();

// Status icons in the same outlined style (the Xanh mode uses STATUS_SVG of app.js)
const POSTER_STATUS_SVG = (() => {
  const k = 'stroke="#17110f" stroke-width="2.2"', svg = (fill, inner = "") => `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9.6" fill="${fill}" ${k}/>${inner}</svg>`;
  return {
    todo: svg("#fffaf4"),
    doing: svg("#fffaf4", `<path d="M12 2.4a9.6 9.6 0 0 1 0 19.2z" fill="#f5c22b" ${k}/>`),
    done: svg("#3fa535", '<path d="m7.4 12.4 3.1 3.1 6-6.2" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>'),
    delayed: svg("#e2401b", '<path d="M12 6.6v6.4" stroke="#fff" stroke-width="2.8" stroke-linecap="round"/><circle cx="12" cy="16.9" r="1.6" fill="#fff"/>'),
  };
})();
