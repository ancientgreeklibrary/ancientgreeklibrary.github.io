/* PDFKit subset-embeds DejaVu Serif. Layout is line based, including page breaks
   inside a single passage or a whole column of continuous Greek. */
async function writePDF(d) {
  const response = await fetch("vendor/DejaVuSerif.ttf");
  if (!response.ok) throw Error("The Greek PDF font is unavailable.");
  const font = await response.arrayBuffer();
  const pdf = new self.PDFDocument({
    autoFirstPage: false,
    margin: 0,
    compress: true,
    info: { Title: d.title, Author: d.byline, Subject: labels(d).join(" • ") },
  });
  const chunks = [];
  const finished = new Promise((resolve, reject) => {
    pdf.on("data", (chunk) => chunks.push(chunk));
    pdf.on("error", reject);
    pdf.on("end", () => resolve(new Blob(chunks, { type: "application/pdf" })));
  });
  pdf.font(font);
  const ink = "#242726",
    blue = "#172c44",
    muted = "#575e60",
    accent = "#92412d";
  const wide = parallel(d) && d.sources.length > 2;
  const gap = 20,
    left = 44;
  let y = 0,
    page = 0,
    bottom = 0,
    width = 0,
    cols = 0,
    inTable = false;
  const widths = new Map();
  function sizeOf(value, size) {
    const key = size + " " + value;
    if (!widths.has(key)) {
      if (widths.size > 45000) widths.clear();
      widths.set(key, pdf.fontSize(size).widthOfString(value));
    }
    return widths.get(key);
  }
  function split(text, w, size) {
    const out = [];
    for (const part of text.normalize("NFC").split(/\r?\n/)) {
      let line = "",
        used = 0;
      const space = sizeOf(" ", size);
      for (let word of part.split(/\s+/u)) {
        if (!word) continue;
        let len = sizeOf(word, size);
        if (line && used + space + len > w - 1) {
          out.push(line);
          line = "";
          used = 0;
        }
        if (len > w - 1) {
          for (const ch of word) {
            const add = sizeOf(ch, size);
            if (used + add > w - 1 && line) {
              out.push(line);
              line = "";
              used = 0;
            }
            line += ch;
            used += add;
          }
          continue;
        }
        used += len + (line ? space : 0);
        line += (line ? " " : "") + word;
      }
      out.push(line);
    }
    return out;
  }
  function draw(s, x, at, size, color) {
    if (s) pdf.fontSize(size).fillColor(color).text(s, x, at, { lineBreak: false });
  }
  function line(x1, y1, x2, y2) {
    pdf.save().strokeColor("#D7D1C7").lineWidth(0.6).moveTo(x1, y1).lineTo(x2, y2).stroke().restore();
  }
  function headers() {
    labels(d).forEach((l, i) => draw(l, left + i * (cols + gap), y, 8.5, accent));
    y += 16;
    line(left, y - 2, left + width, y - 2);
    y += 4;
  }
  function next() {
    // Give large synopses the same minimum readable column width as a three-way PDF.
    const size = wide && d.sources.length > 4 ? [595.28, 44 * 2 + 198 * d.sources.length] : "A4";
    pdf.addPage({ size, layout: wide ? "landscape" : "portrait", margin: 0 });
    page++;
    width = pdf.page.width - left * 2;
    bottom = pdf.page.height - 54;
    cols = (width - (d.sources.length - 1) * gap) / d.sources.length;
    line(left, bottom + 13, left + width, bottom + 13);
    const brief = split(d.title, width - 55, 8)[0];
    draw(brief, left, bottom + 20, 8, muted);
    const num = String(page);
    draw(num, left + width - sizeOf(num, 9), bottom + 19, 9, accent);
    y = 40;
    if (inTable) headers();
    if (page % 10 === 0) postMessage({ message: "Preparing PDF · page " + page.toLocaleString() });
  }
  function need(h) {
    if (y + h > bottom) next();
  }
  function paragraph(text, size, color, after = 6, keep = 0) {
    if (!text) return;
    const leading = size * 1.48;
    const lines = split(text, width, size);
    need(Math.min(2, lines.length) * leading + keep);
    for (let i = 0; i < lines.length; i++) {
      need(leading + (i === lines.length - 1 ? keep : 0));
      draw(lines[i], left, y, size, color);
      y += leading;
    }
    y += after;
  }
  next();
  paragraph(d.title, 21, blue, 5, 18);
  paragraph(d.byline, 11, muted, 7);
  paragraph(d.description, 9, accent, 5);
  if (!parallel(d)) paragraph(labels(d).join("   ·   "), 9, accent, 6);
  d.notices.forEach((s) => paragraph(s, 8.5, muted, 4));
  y += 6;
  for (const r of d.blocks) {
    if (r.type !== "row") {
      inTable = false;
      if (r.type === "heading") {
        y += 8;
        paragraph(r.text, 14, blue, 7, 44);
      } else {
        paragraph(r.ref, 9, accent, 4, 18);
        paragraph(r.text, 9, muted, 9);
      }
      continue;
    }
    if (parallel(d) && !inTable) {
      need(64);
      headers();
      inTable = true;
    }
    if (r.ref) paragraph(r.ref, 8.4, accent, 3, 21);
    if (parallel(d)) {
      const size = wide ? 10 : 10.4,
        leading = size * 1.54;
      const groups = r.cells.map((s) => split(s || "—", cols, size));
      const length = Math.max(...groups.map((g) => g.length));
      for (let i = 0; i < length; i++) {
        need(leading);
        groups.forEach((g, j) => {
          const x = left + j * (cols + gap);
          if (j) line(x - gap / 2, y - 1, x - gap / 2, y + leading - 1);
          draw(g[i], x, y, size, r.keys[j] === "greek" ? blue : ink);
        });
        y += leading;
      }
      y += 8;
    } else {
      r.cells.forEach((s, i) => {
        if (!s) return;
        const k = r.keys[i];
        if (stacked(d)) paragraph(label(d, k), 8.5, accent, 1, 32);
        paragraph(s, k === "greek" ? 12 : 11, k === "greek" ? blue : ink, 7);
      });
    }
    if (extra(r)) paragraph(extra(r), 9, muted, 8);
  }
  inTable = false;
  if (d.credits.length) {
    need(58);
    y += 8;
    line(left, y, left + width, y);
    y += 10;
    paragraph("Sources", 10, accent, 5, 20);
    d.credits.forEach((s) => paragraph(s, 8.5, muted, 3));
  }
  pdf.end();
  return finished;
}
