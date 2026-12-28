/* Dedicated worker. Only local assets are loaded, and only for the chosen format. */
"use strict";
const esc = (s) =>
  String(s ?? "")
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, "")
    .replace(
      /[&<>"']/g,
      (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]
    );
const xml = '<?xml version="1.0" encoding="UTF-8"?>';
const utf = (s) => fflate.strToU8(s);
const parallel = (d) => d.layout === "parallel" && d.sources.length > 1;
const stacked = (d) => d.layout === "interlinear" && d.sources.length > 1;
const label = (d, k) => d.sources.find((c) => c.key === k).label;
const labels = (d) => d.sources.map((c) => c.label);
const extra = (r) =>
  [
    r.shared,
    r.sourceNote,
    r.verification === "mismatch"
      ? "AI source differs from this edition."
      : r.verification === "unverified"
        ? "AI source match unverified."
        : "",
    r.note,
  ]
    .filter(Boolean)
    .join("\n");
const styles =
  'body{margin:0 auto;max-width:65em;padding:4%;font:1.08em/1.65 Georgia,"DejaVu Serif",serif;color:#252422;background:#fff}h1{font-size:1.9em;line-height:1.15}h2{font-size:1.25em}header,footer{padding:1em 0}header{border-bottom:2px solid #a4482c}footer{border-top:1px solid #ccc;margin-top:2em}header p,footer,.ref,.label,.note{font:0.84em/1.6 system-ui,sans-serif;color:#56534c}.note{white-space:pre-wrap}.label,.ref{display:block;color:#91432e}.human .label{color:#266046}.ai .label,.traditional .label{color:#895407}section{margin:1em 0}.cell{white-space:pre-wrap;overflow-wrap:anywhere;margin:0 0 .6em}table{border-spacing:0;width:100%;table-layout:fixed}td,th{vertical-align:top;text-align:left;padding:0 .6em 0 0}td+td,th+th{padding-left:.6em;border-left:1px solid #ddd}footer{overflow-wrap:anywhere}@media print{@page{margin:17mm}h1,h2,.ref,.label{break-after:avoid}}';
function html(d, epub = false) {
  let rows = [];
  for (const r of d.blocks) {
    if (r.type === "heading") {
      rows.push("<h2>" + esc(r.text) + "</h2>");
      continue;
    }
    const ref = r.ref ? '<span class="ref">' + esc(r.ref) + "</span>" : "";
    if (r.type === "analysis") {
      rows.push("<section>" + ref + '<div class="note">' + esc(r.text) + "</div></section>");
      continue;
    }
    let cells = r.keys
      .map((k, i) => {
        const l = stacked(d) ? '<span class="label">' + esc(label(d, k)) + "</span>" : "";
        const text =
          '<div class="cell ' +
          k +
          '">' +
          l +
          '<span lang="' +
          (k === "greek" ? "grc" : "en") +
          '">' +
          esc(r.cells[i] || "—") +
          "</span></div>";
        return parallel(d) ? "<td>" + text + "</td>" : r.cells[i] ? text : "";
      })
      .join("");
    if (parallel(d)) cells = "<table><tbody><tr>" + cells + "</tr></tbody></table>";
    rows.push(
      "<section>" +
        ref +
        cells +
        (extra(r) ? '<div class="note">' + esc(extra(r)) + "</div>" : "") +
        "</section>"
    );
  }
  const top = parallel(d)
    ? "<table><thead><tr>" +
      labels(d)
        .map((c) => '<th class="label">' + esc(c) + "</th>")
        .join("") +
      "</tr></thead><tbody><tr>" +
      labels(d)
        .map(() => "<td></td>")
        .join("") +
      "</tr></tbody></table>"
    : '<p class="label">' + labels(d).map(esc).join(" · ") + "</p>";
  return (
    (epub ? xml : "") +
    '<!DOCTYPE html><html lang="en" xmlns="http://www.w3.org/1999/xhtml"><head><meta charset="utf-8"/>' +
    '<meta name="viewport" content="width=device-width, initial-scale=1"/><title>' +
    esc(d.title) +
    "</title><style>" +
    styles +
    "</style></head><body>" +
    "<header><h1>" +
    esc(d.title) +
    "</h1><p>" +
    esc(d.byline) +
    "</p><p>" +
    esc(d.description) +
    "</p>" +
    d.notices.map((t) => "<p>" + esc(t) + "</p>").join("") +
    "</header><main>" +
    top +
    rows.join("") +
    "</main><footer>" +
    d.credits.map((t) => "<div>" + esc(t) + "</div>").join("") +
    "</footer></body></html>"
  );
}
function epub(d) {
  const id =
    esc(d.credits.find((x) => /^https?:/.test(x)) || d.title) +
    "#" +
    d.sources.map((c) => c.key).join("-") +
    "-" +
    d.layout +
    "-" +
    Number(d.continuous);
  return fflate.zipSync(
    {
      mimetype: [utf("application/epub+zip"), { level: 0 }],
      "META-INF/container.xml": utf(
        xml +
          '<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>'
      ),
      "book.opf": utf(
        xml +
          '<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="book">' +
          '<metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="book">' +
          id +
          "</dc:identifier><dc:title>" +
          esc(d.title) +
          "</dc:title>" +
          "<dc:language>" +
          (d.sources[0].key === "greek" ? "grc" : "en") +
          "</dc:language><dc:creator>" +
          esc(d.byline || "Ancient Greek Library") +
          '</dc:creator><meta property="dcterms:modified">' +
          new Date().toISOString().slice(0, 19) +
          "Z</meta></metadata>" +
          '<manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="text" href="text.xhtml" media-type="application/xhtml+xml"/></manifest>' +
          '<spine><itemref idref="text"/></spine></package>'
      ),
      "nav.xhtml": utf(
        xml +
          '<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>Contents</title></head><body><nav epub:type="toc"><h1>Contents</h1><ol><li><a href="text.xhtml">' +
          esc(d.title) +
          "</a></li></ol></nav></body></html>"
      ),
      "text.xhtml": utf(html(d, true)),
    },
    { level: 5 }
  );
}
function wrap(s, width) {
  const lines = [];
  for (const para of s.split("\n")) {
    let line = "";
    for (const word of para.split(/\s+/)) {
      if (line && line.length + word.length + 1 > width) {
        lines.push(line);
        line = "";
      }
      line += (line ? " " : "") + word;
    }
    lines.push(line);
  }
  return lines;
}
function plain(d, md = false) {
  const raw = (s) => (md ? esc(s).replace(/([\\*_~|\x60\[\]])/g, "\\$1") : s);
  const lines = [
    (md ? "# " : "") + raw(d.title),
    raw(d.byline),
    d.description,
    labels(d).join(" · "),
    ...d.notices.map(raw),
    "",
  ];
  const parallelText = (cells) => {
    const width = Math.floor(106 / cells.length);
    const columns = cells.map((s) => wrap(s, width));
    return Array.from({ length: Math.max(...columns.map((c) => c.length)) }, (_, i) =>
      columns
        .map((c) => (c[i] || "").padEnd(width))
        .join("   │   ")
        .trimEnd()
    ).join("\n");
  };
  if (parallel(d) && !md) lines.push(parallelText(labels(d)), "");
  for (const r of d.blocks) {
    if (r.type === "heading") {
      lines.push((md ? "## " : "") + raw(r.text), "");
      continue;
    }
    if (r.ref) lines.push((md ? "**" : "") + raw(r.ref) + (md ? "**" : ""));
    if (r.type === "analysis") lines.push(raw(r.text));
    else if (parallel(d)) {
      if (md)
        lines.push(
          "",
          "| " + labels(d).join(" | ") + " |",
          "| " + r.keys.map(() => "---").join(" | ") + " |",
          "| " + r.cells.map((c) => raw(c || "—").replace(/\n/g, "<br/>")).join(" | ") + " |"
        );
      else lines.push(parallelText(r.cells));
    } else
      r.cells.forEach((s, i) => {
        if (!s) return;
        if (stacked(d)) lines.push((md ? "**" : "") + label(d, r.keys[i]) + (md ? "**" : ""));
        lines.push(raw(s));
        if (md) lines.push("");
      });
    if (extra(r)) lines.push("", raw(extra(r)));
    lines.push("");
  }
  return [...lines, md ? "---" : "──────────", ...d.credits.map(raw)].join("\n") + "\n";
}
function csv(d) {
  const cell = (v) => {
    let s = String(v || "");
    if (/^(?:\s*[=+\-@]|[\r\n\t])/.test(s)) s = "'" + s;
    return '"' + s.replace(/"/g, '""') + '"';
  };
  const lines = [["Title", "Edition", "Reading", "Ref", ...labels(d), "Notes"]];
  for (const r of d.blocks) {
    // Bound spreadsheet fields. Retain the source column for sequential blocks.
    const cols = d.sources.map((c) => (r.keys?.includes(c.key) ? r.cells[r.keys.indexOf(c.key)] : ""));
    const note = r.type === "row" ? extra(r) : r.text;
    const n = Math.max(1, ...[...cols, note].map((x) => Math.ceil(x.length / 30000)));
    const chunks = [...cols, note].map((x) => x.match(/[\s\S]{1,15000}/gu) || []);
    for (let i = 0; i < Math.max(n, ...chunks.map((x) => x.length)); i++)
      lines.push([d.title, d.byline, d.description, r.ref, ...chunks.map((parts) => parts[i] || "")]);
  }
  lines.push(["Sources", ...Array(3 + d.sources.length).fill(""), [...d.notices, ...d.credits].join("\n")]);
  return "\ufeff" + lines.map((r) => r.map(cell).join(",")).join("\r\n");
}

self.onmessage = async ({ data: { doc, format } }) => {
  try {
    const types = {
      pdf: "application/pdf",
      docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      epub: "application/epub+zip",
      html: "text/html;charset=utf-8",
      txt: "text/plain;charset=utf-8",
      md: "text/markdown;charset=utf-8",
      json: "application/json;charset=utf-8",
      csv: "text/csv;charset=utf-8",
    };
    let data;
    if (format === "pdf") {
      importScripts("vendor/pdfkit.js", "pdf.js");
      data = await writePDF(doc);
    } else if (format === "docx" || format === "epub") {
      importScripts("vendor/fflate.js");
      if (format === "docx") {
        importScripts("docx.js");
        data = writeDocx(doc);
      } else data = epub(doc);
    } else if (format === "html") data = html(doc);
    else if (format === "json") data = JSON.stringify(doc, null, 2);
    else if (format === "csv") data = csv(doc);
    else data = plain(doc, format === "md");
    postMessage({ blob: new Blob([data], { type: types[format] }) });
  } catch (error) {
    postMessage({ error: error.message });
  }
};
