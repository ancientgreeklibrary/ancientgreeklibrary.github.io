/* Native WordprocessingML. Tables can break across pages, including single long rows. */
function writeDocx(d) {
  const w = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
  const rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const packageRel = "http://schemas.openxmlformats.org/package/2006/relationships";
  const wide = parallel(d) && d.sources.length > 2;
  const width = wide ? Math.min(31680, Math.max(16838, 2380 * d.sources.length + 2160)) : 11906,
    height = wide ? 11906 : 16838;
  const colWidth = Math.floor((width - 2160) / d.sources.length);
  const defs = [
    ["Normal", "Body text", 23, "262725", 105],
    ["Title", "Title", 40, "1E252F", 150],
    ["Heading1", "Heading 1", 29, "793E2C", 135],
    ["Label", "Text label", 18, "8D402C", 58],
    ["Greek", "Ancient Greek", 25, "172C44", 105],
    ["Byline", "Edition details", 20, "565B60", 108],
    ["Foot", "Page number", 17, "526071", 60],
    ["Ref", "Passage reference", 17, "825039", 48],
    ["Notes", "Reader notes", 18, "424749", 88],
    ["Flow", "Continuous text", 23, "262725", 0],
    ["FlowGreek", "Continuous Greek", 25, "172C44", 0],
  ];
  const styles =
    xml +
    '<w:styles xmlns:w="' +
    w +
    '">' +
    defs
      .map(([id, name, size, color, after]) => {
        const sans = ["Foot", "Byline", "Label", "Ref", "Notes"].includes(id);
        const font = sans ? "Calibri" : "Cambria";
        return (
          '<w:style w:type="paragraph" w:styleId="' +
          id +
          '"' +
          (id === "Normal" ? ' w:default="1"' : "") +
          '><w:name w:val="' +
          name +
          '"/>' +
          "<w:pPr>" +
          (["Heading1", "Label", "Title", "Ref"].includes(id) ? "<w:keepNext/>" : "") +
          '<w:spacing w:before="' +
          (id === "Heading1" ? 235 : id === "Ref" ? 85 : 0) +
          '" w:after="' +
          after +
          '" w:line="285" w:lineRule="auto"/>' +
          (id === "Heading1" ? '<w:outlineLvl w:val="0"/>' : "") +
          "</w:pPr>" +
          '<w:rPr><w:rFonts w:ascii="' +
          font +
          '" w:hAnsi="' +
          font +
          '"/>' +
          (["Heading1", "Title", "Label"].includes(id) ? "<w:b/>" : "") +
          '<w:color w:val="' +
          color +
          '"/><w:sz w:val="' +
          size +
          '"/><w:lang w:val="' +
          (id.includes("Greek") ? "el-GR" : "en-US") +
          '"/></w:rPr></w:style>'
        );
      })
      .join("") +
    "</w:styles>";
  function p(text, style = "Normal") {
    if (!text) return "<w:p/>";
    const parts = [];
    let start = 0;
    // Keep paragraphs below the limits of common Word processors.
    while (start < text.length) {
      let end = Math.min(text.length, start + 4800);
      if (end < text.length) {
        const cut = text.lastIndexOf(" ", end);
        if (cut > start + 3500) end = cut + 1;
        if (/[\uD800-\uDBFF]/.test(text[end - 1])) end--;
      }
      const body = esc(text.slice(start, end)).replace(/\r?\n/g, '</w:t><w:br/><w:t xml:space="preserve">');
      parts.push(
        '<w:p><w:pPr><w:pStyle w:val="' +
          style +
          '"/></w:pPr><w:r><w:t xml:space="preserve">' +
          body +
          "</w:t></w:r></w:p>"
      );
      start = end;
    }
    return parts.join("");
  }
  const cell = (s, style, span = 1) =>
    '<w:tc><w:tcPr><w:tcW w:w="' +
    colWidth * span +
    '" w:type="dxa"/>' +
    (span > 1 ? '<w:gridSpan w:val="' + span + '"/>' : "") +
    (style === "Label" ? '<w:shd w:fill="F1EEE7"/>' : "") +
    '<w:vAlign w:val="top"/></w:tcPr>' +
    p(s, style) +
    "</w:tc>";
  const body = [p(d.title, "Title"), p(d.byline, "Byline"), p(d.description, "Byline")];
  if (!parallel(d)) body.push(p(labels(d).join("   ·   "), "Label"));
  d.notices.forEach((n) => body.push(p(n, "Notes")));
  let table = false;
  const style = (k) =>
    d.continuous && !stacked(d) ? (k === "greek" ? "FlowGreek" : "Flow") : k === "greek" ? "Greek" : "Normal";
  function open() {
    if (table) return;
    table = true;
    body.push(
      '<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/>' +
        '<w:tblBorders><w:insideV w:val="single" w:sz="4" w:color="D5D0C5"/></w:tblBorders><w:tblLayout w:type="fixed"/>' +
        '<w:tblCellMar><w:top w:w="45" w:type="dxa"/><w:left w:w="140" w:type="dxa"/><w:bottom w:w="45" w:type="dxa"/><w:right w:w="140" w:type="dxa"/></w:tblCellMar></w:tblPr>' +
        "<w:tblGrid>" +
        d.sources.map(() => '<w:gridCol w:w="' + colWidth + '"/>').join("") +
        "</w:tblGrid>" +
        "<w:tr><w:trPr><w:tblHeader/></w:trPr>" +
        labels(d)
          .map((s) => cell(s, "Label"))
          .join("") +
        "</w:tr>"
    );
  }
  function close() {
    if (table) body.push("</w:tbl>");
    table = false;
  }
  for (const r of d.blocks) {
    if (r.type !== "row") {
      close();
      if (r.ref) body.push(p(r.ref, "Ref"));
      body.push(p(r.text, r.type === "heading" ? "Heading1" : "Notes"));
      continue;
    }
    if (parallel(d)) {
      open();
      if (r.ref) body.push("<w:tr>" + cell(r.ref, "Ref", r.keys.length) + "</w:tr>");
      body.push("<w:tr>" + r.cells.map((s, i) => cell(s || "—", style(r.keys[i]))).join("") + "</w:tr>");
      if (extra(r)) body.push("<w:tr>" + cell(extra(r), "Notes", r.keys.length) + "</w:tr>");
    } else {
      if (r.ref) body.push(p(r.ref, "Ref"));
      r.cells.forEach((s, i) => {
        if (!s) return;
        if (stacked(d)) body.push(p(label(d, r.keys[i]), "Label"));
        body.push(p(s, style(r.keys[i])));
      });
      if (extra(r)) body.push(p(extra(r), "Notes"));
    }
  }
  close();
  if (d.credits.length) body.push(p("Sources", "Heading1"), ...d.credits.map((c) => p(c, "Notes")));
  const doc =
    xml +
    '<w:document xmlns:w="' +
    w +
    '" xmlns:r="' +
    rel +
    '"><w:body>' +
    body.join("") +
    '<w:sectPr><w:footerReference w:type="default" r:id="footer"/><w:pgSz w:w="' +
    width +
    '" w:h="' +
    height +
    '"' +
    (wide ? ' w:orient="landscape"' : "") +
    '/><w:pgMar w:top="1020" w:bottom="1080" w:left="1080" w:right="1080" w:header="480" w:footer="510" w:gutter="0"/></w:sectPr></w:body></w:document>';
  const footer =
    xml +
    '<w:ftr xmlns:w="' +
    w +
    '"><w:p><w:pPr><w:pStyle w:val="Foot"/><w:jc w:val="right"/></w:pPr><w:r><w:t xml:space="preserve">' +
    esc(d.title.slice(0, 60)) +
    '    ·    </w:t></w:r><w:fldSimple w:instr="PAGE"/></w:p></w:ftr>';
  function rels(items) {
    return (
      xml +
      '<Relationships xmlns="' +
      packageRel +
      '">' +
      items
        .map(
          ([id, type, target]) =>
            '<Relationship Id="' + id + '" Type="' + rel + "/" + type + '" Target="' + target + '"/>'
        )
        .join("") +
      "</Relationships>"
    );
  }
  return fflate.zipSync(
    {
      "[Content_Types].xml": utf(
        xml +
          '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
          '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
          ["document", "styles", "footer"]
            .map(
              (id) =>
                '<Override PartName="/word/' +
                id +
                '.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.' +
                (id === "document" ? "document.main" : id) +
                '+xml"/>'
            )
            .join("") +
          "</Types>"
      ),
      "_rels/.rels": utf(rels([["doc", "officeDocument", "word/document.xml"]])),
      "word/_rels/document.xml.rels": utf(
        rels([
          ["s", "styles", "styles.xml"],
          ["footer", "footer", "footer.xml"],
        ])
      ),
      "word/styles.xml": utf(styles),
      "word/document.xml": utf(doc),
      "word/footer.xml": utf(footer),
    },
    { level: 5 }
  );
}
