(function () {
  "use strict";

  // 1. Theme toggle (persisted in localStorage)
  var root = document.documentElement;
  var saved = null;
  try { saved = localStorage.getItem("aegean_wiki_theme"); } catch (_) {}
  if (saved === "dark" || saved === "light") {
    root.setAttribute("data-theme", saved);
  }
  var themeBtn = document.getElementById("theme-toggle");
  function syncThemeLabel() {
    if (!themeBtn) return;
    var dark = root.getAttribute("data-theme") === "dark";
    themeBtn.textContent = dark ? "Light" : "Dark";
    themeBtn.setAttribute("aria-pressed", dark ? "true" : "false");
  }
  syncThemeLabel();
  if (themeBtn) {
    themeBtn.addEventListener("click", function () {
      var next = root.getAttribute("data-theme") === "dark" ? "light" : "dark";
      root.setAttribute("data-theme", next);
      try { localStorage.setItem("aegean_wiki_theme", next); } catch (_) {}
      syncThemeLabel();
    });
  }

  // 2. Offline-safe instant search (uses window.AEGEAN_SEARCH_INDEX loaded from assets/search-index.js)
  function foldText(s) {
    var str = String(s || "");
    try {
      str = str.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    } catch (_) {}
    return str.replace(/\u03c2/g, "\u03c3").toLowerCase();
  }

  function isWordChar(code) {
    return (
      (code >= 48 && code <= 57) ||
      (code >= 65 && code <= 90) ||
      (code >= 97 && code <= 122) ||
      (code >= 0x0370 && code <= 0x03ff) ||
      (code >= 0x1f00 && code <= 0x1fff)
    );
  }

  function hasWordPrefix(hay, term) {
    if (!hay || !term) return false;
    var pos = hay.indexOf(term);
    while (pos !== -1) {
      if (pos === 0 || !isWordChar(hay.charCodeAt(pos - 1))) return true;
      pos = hay.indexOf(term, pos + 1);
    }
    return false;
  }

  function hasWholeWord(hay, term) {
    if (!hay || !term) return false;
    var pos = hay.indexOf(term);
    while (pos !== -1) {
      var leftOk = pos === 0 || !isWordChar(hay.charCodeAt(pos - 1));
      var endPos = pos + term.length;
      var rightOk = endPos >= hay.length || !isWordChar(hay.charCodeAt(endPos));
      if (leftOk && rightOk) return true;
      pos = hay.indexOf(term, pos + 1);
    }
    return false;
  }

  var input = document.getElementById("wiki-search-input");
  var panel = document.getElementById("wiki-search-results");
  var prefix = root.getAttribute("data-root-prefix") || "";
  if (input && panel) {
    var preparedIdx = null;
    var preparedSource = null;
    var activeIdx = -1;
    var currentLinks = [];

    function getPreparedIndex() {
      var raw = window.AEGEAN_SEARCH_INDEX;
      if (!Array.isArray(raw) || !raw.length) return null;
      if (preparedIdx && preparedSource === raw) return preparedIdx;
      preparedSource = raw;
      preparedIdx = new Array(raw.length);
      for (var i = 0; i < raw.length; i++) {
        var row = raw[i];
        var tRaw = String(row.t || "");
        var sRaw = String(row.s || "");
        var kRaw = String(row.k || "");
        var tFold = foldText(tRaw);
        var sFold = foldText(sRaw);
        var kFold = foldText(kRaw);
        var dashIdx = tFold.indexOf(" — ");
        if (dashIdx === -1) dashIdx = tFold.indexOf(" - ");
        var authorFold = dashIdx !== -1 ? tFold.slice(0, dashIdx).trim() : tFold;
        var titleFold = dashIdx !== -1 ? tFold.slice(dashIdx + 3).trim() : tFold;
        var kindBoost = 0;
        if (sRaw.indexOf("Human + AI") !== -1) kindBoost = 40;
        else if (sRaw.indexOf("Human") !== -1) kindBoost = 32;
        else if (sRaw.indexOf("AI Draft") !== -1) kindBoost = 22;
        else if (sRaw.indexOf("Author") === 0) kindBoost = 28;
        else if (sRaw.indexOf("Commentator") === 0) kindBoost = 16;
        else if (sRaw.indexOf("Work") === 0) kindBoost = 10;
        preparedIdx[i] = {
          row: row,
          tFold: tFold,
          authorFold: authorFold,
          titleFold: titleFold,
          sFold: sFold,
          kFold: kFold,
          allFold: tFold + " " + sFold + " " + kFold,
          kindBoost: kindBoost,
          isAuthor: sRaw.indexOf("Author") === 0
        };
      }
      return preparedIdx;
    }

    function clampPanel() {
      if (!panel.classList.contains("open")) return;
      panel.style.left = "";
      panel.style.right = "";
      panel.style.maxWidth = "";
      var vw = window.innerWidth || document.documentElement.clientWidth || 390;
      var rect = panel.getBoundingClientRect();
      if (rect.width > vw - 16) {
        panel.style.maxWidth = (vw - 16) + "px";
        rect = panel.getBoundingClientRect();
      }
      if (rect.left < 8) {
        panel.style.left = "0px";
        panel.style.right = "auto";
        rect = panel.getBoundingClientRect();
        if (rect.left < 8) {
          panel.style.left = Math.round(8 - rect.left) + "px";
        }
        rect = panel.getBoundingClientRect();
      }
      if (rect.right > vw - 8) {
        var curLeft = parseFloat(panel.style.left || "0");
        if (panel.style.left) {
          panel.style.left = Math.round(curLeft - (rect.right - (vw - 8))) + "px";
        } else {
          panel.style.right = "0px";
        }
      }
    }

    function syncActive() {
      for (var i = 0; i < currentLinks.length; i++) {
        var on = i === activeIdx;
        currentLinks[i].classList.toggle("active", on);
        currentLinks[i].setAttribute("aria-selected", on ? "true" : "false");
        if (on && currentLinks[i].scrollIntoView) {
          currentLinks[i].scrollIntoView({ block: "nearest" });
        }
      }
    }

    function renderHits(query) {
      var q = foldText(query).trim();
      activeIdx = -1;
      currentLinks = [];
      if (!q) {
        panel.classList.remove("open");
        panel.innerHTML = "";
        return;
      }
      var idx = getPreparedIndex();
      if (!idx) {
        panel.innerHTML = '<div class="search-item"><div class="search-item-meta">Loading library search index…</div></div>';
        panel.classList.add("open");
        clampPanel();
        return;
      }
      var terms = q.split(/\s+/).filter(Boolean);
      var scored = [];
      for (var i = 0; i < idx.length; i++) {
        var entry = idx[i];
        var ok = true;
        for (var j = 0; j < terms.length; j++) {
          if (entry.allFold.indexOf(terms[j]) === -1) { ok = false; break; }
        }
        if (!ok) continue;

        var score = entry.kindBoost;
        if (q === entry.tFold || q === entry.titleFold || q === entry.authorFold) {
          score += entry.isAuthor ? 1260 : 1200;
        }
        var allInTitle = true;
        var allTitleWordPrefix = true;
        var allTitleWholeWord = true;
        var allKeyWordPrefix = true;
        for (var j2 = 0; j2 < terms.length; j2++) {
          var t = terms[j2];
          if (entry.tFold.indexOf(t) === -1) {
            allInTitle = false;
            allTitleWordPrefix = false;
            allTitleWholeWord = false;
          } else {
            if (!hasWordPrefix(entry.tFold, t)) allTitleWordPrefix = false;
            if (!hasWholeWord(entry.tFold, t)) allTitleWholeWord = false;
          }
          if (!hasWordPrefix(entry.kFold, t) && !hasWordPrefix(entry.tFold, t)) {
            allKeyWordPrefix = false;
          }
        }
        if (allTitleWholeWord) {
          score += 700;
        } else if (allTitleWordPrefix) {
          score += 460;
        } else if (allInTitle) {
          score += 240;
        } else if (allKeyWordPrefix) {
          score += 180;
        } else {
          score += 15;
        }
        if (entry.titleFold.indexOf(q) === 0 || entry.authorFold.indexOf(q) === 0 || entry.tFold.indexOf(q) === 0) {
          score += 160;
        }
        if (hasWholeWord(entry.titleFold, q)) {
          score += 160;
        } else if (entry.titleFold.indexOf(q) !== -1 && hasWordPrefix(entry.titleFold, q)) {
          score += 80;
        }
        score -= Math.min(entry.tFold.length, 140) * 0.15;
        scored.push({ score: score, row: entry.row });
      }
      scored.sort(function (a, b) { return b.score - a.score; });
      var totalMatches = scored.length;
      var top = scored.slice(0, 18);

      if (!top.length) {
        panel.innerHTML = '<div class="search-item"><div class="search-item-meta">No matching works, authors, commentators, or categories.</div></div>';
      } else {
        var html = top.map(function (item, idxPos) {
          var m = item.row;
          return (
            '<a class="search-item" role="option" aria-selected="false" data-search-idx="' + idxPos + '" href="' + prefix + m.u + '">' +
              '<div class="search-item-title">' + escapeHtml(m.t) + '</div>' +
              '<div class="search-item-meta">' + escapeHtml(m.s) + '</div>' +
            '</a>'
          );
        }).join("");
        html += '<div class="search-meta-bar">' +
          (totalMatches > top.length
            ? ('Showing top ' + top.length + ' of ' + totalMatches.toLocaleString() + ' matches · tap a result or press Enter')
            : (totalMatches + (totalMatches === 1 ? ' match' : ' matches') + ' · tap a result or press Enter')) +
        '</div>';
        panel.innerHTML = html;
        currentLinks = Array.prototype.slice.call(panel.querySelectorAll("a.search-item"));
      }
      panel.classList.add("open");
      clampPanel();
    }

    input.addEventListener("input", function () { renderHits(input.value); });
    input.addEventListener("search", function () { renderHits(input.value); });
    input.addEventListener("focus", function () { if (input.value.trim()) renderHits(input.value); });
    input.addEventListener("keydown", function (ev) {
      if (ev.key === "ArrowDown") {
        if (!panel.classList.contains("open") && input.value.trim()) renderHits(input.value);
        if (currentLinks.length) {
          ev.preventDefault();
          activeIdx = (activeIdx + 1) % currentLinks.length;
          syncActive();
        }
      } else if (ev.key === "ArrowUp") {
        if (currentLinks.length) {
          ev.preventDefault();
          activeIdx = activeIdx <= 0 ? currentLinks.length - 1 : activeIdx - 1;
          syncActive();
        }
      } else if (ev.key === "Enter") {
        ev.preventDefault();
        if (!panel.classList.contains("open") && input.value.trim()) renderHits(input.value);
        var chosen = currentLinks[activeIdx >= 0 ? activeIdx : 0];
        if (chosen && chosen.href) {
          window.location.href = chosen.href;
        } else {
          input.blur();
        }
      } else if (ev.key === "Escape") {
        panel.classList.remove("open");
        activeIdx = -1;
      }
    });
    window.addEventListener("resize", clampPanel);
    window.addEventListener("load", function () {
      if (input.value.trim() && !preparedIdx) renderHits(input.value);
    });
    document.addEventListener("click", function (ev) {
      if (!panel.contains(ev.target) && ev.target !== input) panel.classList.remove("open");
    });
    document.addEventListener("keydown", function (ev) {
      if (ev.key === "/" && document.activeElement !== input &&
          !/INPUT|TEXTAREA|SELECT/.test((document.activeElement || {}).tagName || "")) {
        ev.preventDefault();
        input.focus();
      } else if (ev.key === "Escape") {
        panel.classList.remove("open");
      }
    });
  }

  function escapeHtml(s) {
    return String(s || "").replace(/[&<>"']/g, function (ch) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch];
    });
  }

  // Reader controls and whole-work downloads are mounted by the Library adapter below.
  document.addEventListener("click", function (ev) {
    var a = ev.target && ev.target.closest ? ev.target.closest("a.ai-report-link") : null;
    if (!a) return;
    var row = a.closest(".passage-row, .ed-unit");
    if (!row) return;
    var wid = a.getAttribute("data-report-work") || "";
    var ref = a.getAttribute("data-report-ref") || "";
    var grcEl = row.querySelector(".greek-text");
    var aiEl = row.querySelector(".tr-ai .en-text");
    var grc = (a.dataset.greek || (grcEl ? grcEl.textContent : "")).trim().slice(0, 500);
    var ai = (a.dataset.english || (aiEl ? aiEl.textContent : "")).trim().slice(0, 500);
    var body = [
      "**Work ID:** `" + wid + "`",
      "**Reference:** `" + ref + "`",
      "**Greek:** " + grc,
      "**AI Draft:** " + ai,
      "",
      "### Reported issue",
      "(Describe the mistranslation or suggest a correction below.)",
    ].join("\n");
    var url = new URL(a.href);
    url.searchParams.set("body", body);
    a.href = url.toString();
  });

  // 3b. Papyri column view toggle (Parallel / Greek Only / Translation Only)
  var papSheet = document.getElementById("papyri-sheet");
  var colViewBtns = document.querySelectorAll("[data-col-view]");
  if (papSheet && colViewBtns.length) {
    colViewBtns.forEach(function (btn) {
      btn.addEventListener("click", function () {
        var v = btn.getAttribute("data-col-view") || "parallel";
        papSheet.classList.remove("reader-greek-only", "reader-translation-only");
        if (v === "greek") papSheet.classList.add("reader-greek-only");
        else if (v === "translation") papSheet.classList.add("reader-translation-only");
        colViewBtns.forEach(function (b) {
          b.classList.toggle("active", b.getAttribute("data-col-view") === v);
        });
      });
    });
  }

  // 4. Filterable directory tables (Works / Authors / Papyri)
  var filterInput = document.getElementById("dir-filter-input");
  var filterPills = document.querySelectorAll("[data-dir-filter]");
  var rows = document.querySelectorAll("[data-filter-row]");
  if (rows.length && (filterInput || filterPills.length)) {
    var activeTag = "all";
    function applyFilter() {
      var q = filterInput ? foldText(filterInput.value).trim() : "";
      var terms = q ? q.split(/\s+/).filter(Boolean) : [];
      rows.forEach(function (r) {
        var hay = r._foldedSearch;
        if (hay === undefined) {
          hay = foldText(r.getAttribute("data-search") || "");
          r._foldedSearch = hay;
        }
        var flags = (r.getAttribute("data-flags") || "").split(" ");
        var tagOk = activeTag === "all" || flags.indexOf(activeTag) !== -1;
        var qOk = true;
        for (var j = 0; j < terms.length; j++) {
          if (hay.indexOf(terms[j]) === -1) { qOk = false; break; }
        }
        r.style.display = (tagOk && qOk) ? "" : "none";
      });
    }
    if (filterInput) {
      filterInput.addEventListener("input", applyFilter);
      filterInput.addEventListener("search", applyFilter);
    }
    filterPills.forEach(function (p) {
      p.addEventListener("click", function () {
        activeTag = p.getAttribute("data-dir-filter") || "all";
        filterPills.forEach(function (x) { x.classList.toggle("active", x === p); });
        applyFilter();
      });
    });
  }

  // 5. Large-work TOC jump/filter powered by per-work toc.js (keeps static HTML compact)
  var tocRail = document.querySelector(".toc-rail[data-current-slug]");
  if (tocRail && Array.isArray(window.AEGEAN_WORK_TOC) && window.AEGEAN_WORK_TOC.length) {
    var curSlug = tocRail.getAttribute("data-current-slug") || "";
    var tocList = tocRail.querySelector(".toc-list");
    var allItems = window.AEGEAN_WORK_TOC;
    var hasComm = tocRail.getAttribute("data-has-commentary") === "1";
    if (tocList) {
      var filterBox = document.createElement("input");
      filterBox.type = "search";
      filterBox.className = "toc-filter";
      filterBox.placeholder = "Jump to section (" + allItems.length + ")…";
      filterBox.setAttribute("aria-label", "Filter sections");
      tocList.parentElement.insertBefore(filterBox, tocList);
      var origHtml = tocList.innerHTML;
      filterBox.addEventListener("input", function () {
        var q = filterBox.value.trim().toLowerCase();
        if (!q) {
          tocList.innerHTML = origHtml;
          return;
        }
        var out = ['<li><a href="index.html">Overview &amp; Info</a></li>'];
        if (hasComm) out.push('<li><a href="commentary.html">Complete Commentary</a></li>');
        var shown = 0;
        for (var i = 0; i < allItems.length; i++) {
          var slug = allItems[i][0];
          var title = allItems[i][1];
          if (title.toLowerCase().indexOf(q) !== -1 || slug.toLowerCase().indexOf(q) !== -1) {
            var cls = slug === curSlug ? ' class="current"' : "";
            out.push('<li><a href="' + escapeHtml(slug) + '.html"' + cls + ">" + escapeHtml(title) + "</a></li>");
            shown++;
            if (shown >= 80) break;
          }
        }
        if (shown === 0) {
          out.push('<li class="toc-ellipsis">No matching sections</li>');
        }
        tocList.innerHTML = out.join("");
      });
    }
  }
})();

/* Shared by the static Library and the Archive. No dependencies at reading time. */
(function (global) {
  "use strict";
  const current = document.currentScript?.src || location.href;
  const base = new URL(new URL(current).pathname.endsWith("/wiki.js") ? "editions/" : "./", current);
  const titles = {
    greek: "Greek",
    human: "Human translation",
    ai: "AI draft",
    traditional: "AI draft · Traditional",
  };
  const layouts = { parallel: "Side by side", interlinear: "Interlinear", sequence: "In sequence" };
  const formats = {
    pdf: "PDF",
    docx: "Word (.docx)",
    epub: "EPUB",
    html: "Web page (.html)",
    txt: "Plain text",
    md: "Markdown",
    json: "JSON",
    csv: "CSV",
  };
  const analysisLabels = {
    gloss: "Lemmas & glosses",
    tags: "Morphology & tags",
    syntax: "Syntax & dependencies",
    notes: "Study notes",
  };
  const unique = (values) => Array.from(new Set(values.filter(Boolean)));
  const available = (book) => Object.keys(titles).filter((k) => book.rows.some((r) => r[k]?.trim()));
  const isAI = (k) => k === "ai" || k === "traditional";
  const clean = (text) => String(text || "").trim();
  function annotations(row, flags) {
    const lines = [];
    if (flags.gloss || flags.tags || flags.syntax) {
      for (const [i, t] of (row.tokens || []).entries()) {
        const data = [String(i + 1) + "  " + (t.text || t.form || "")];
        if (flags.gloss) data.push(t.lemma, t.gloss);
        if (flags.tags) data.push(t.upos, t.xpos, t.feats, t.robinson, t.strongs);
        if (flags.syntax && (t.relation || t.deprel)) {
          const head = t.head_sent ?? t.head;
          const pos = t.sentence_token_index;
          data.push(
            t.sentence_index == null ? "" : "s" + t.sentence_index + (pos == null ? "" : "." + pos),
            t.relation || t.deprel,
            head == null ? "" : "head " + head
          );
        }
        if (t.uncertainty_flagged) data.push("uncertain");
        lines.push(unique(data).join("  ·  "));
      }
    }
    if (flags.notes && row.notes) lines.push(row.notes);
    return lines.join("\n");
  }
  // A common sequence of headings, rows and notes feeds every visual writer.
  // In continuous parallel mode a row contains one independent stream per text.
  function compose(book, options) {
    const { sources, layout, continuous } = options;
    const flags = options.annotations || {};
    const choices = available(book);
    if (
      !sources.length ||
      new Set(sources).size !== sources.length ||
      sources.some((k) => !choices.includes(k)) ||
      !Object.hasOwn(layouts, layout)
    ) {
      throw Error("Choose at least one available text and a reading layout.");
    }
    const selected = sources.map((key) => ({ key, label: titles[key] }));
    const greek = sources.includes("greek");
    const hasAI = sources.some(isAI);
    const rows = book.rows.filter((r) => sources.some((k) => r[k]));
    const credits = unique([
      book.edition,
      book.identifier,
      sources.includes("human") && book.human,
      hasAI && book.ai,
      ...(greek ? rows.map((r) => r.sourceNote) : []),
      book.url,
    ]);
    const notices = [];
    if (flags.syntax && greek) {
      const some = rows.some((r) => r.tokens?.some((t) => t.relation || t.deprel));
      if (!some)
        notices.push(
          "No dependency relations were supplied for this reading. Choose neural parsing in the Archive to request a parse."
        );
      else if (rows.some((r) => r.tokens?.some((t) => !t.relation && !t.deprel)))
        notices.push("Dependency analysis is available for only part of this reading.");
    }
    if (hasAI) {
      notices.push("Exploratory AI draft. Verify the translation against the Greek before citing it.");
      for (const state of ["mismatch", "unverified"]) {
        const refs = unique(
          rows
            .filter((r) => r.verification === state && sources.some((k) => isAI(k) && r[k]))
            .map((r) => r.ref)
        );
        if (refs.length)
          notices.push(
            (state === "mismatch" ? "AI source differs from this edition" : "AI source match unverified") +
              " in " +
              refs.length +
              " passage" +
              (refs.length === 1 ? "" : "s") +
              " (" +
              refs.slice(0, 6).join(", ") +
              (refs.length > 6 ? "…" : "") +
              ")."
          );
      }
    }
    const totals = selected.map((c) => ({ ...c, count: rows.filter((r) => r[c.key]).length }));
    const gaps = totals.filter((c) => c.count < book.rows.length);
    if (gaps.length)
      notices.push(
        gaps
          .map(
            (c) =>
              c.label +
              " appears in " +
              c.count.toLocaleString() +
              " of " +
              book.rows.length.toLocaleString() +
              " source rows"
          )
          .join(". ") + ". Some translations cover a range. Only available text is included."
      );
    if (book.notice) notices.push(book.notice);
    if (Object.values(flags).some(Boolean) && book.parser) credits.push("Analysis · " + book.parser);
    const blocks = [];
    const extra = [];
    const heading = (text, key) => blocks.push({ type: "heading", text, key });
    const flow = layout === "sequence" || sources.length === 1;
    function units(keys, separate) {
      let section = "",
        lastHeading = "";
      let buffer = keys.map(() => []);
      function flush() {
        if (!buffer.some((x) => x.length)) return;
        blocks.push({ type: "row", cells: buffer.map((col) => col.join(" ")), keys });
        buffer = keys.map(() => []);
      }
      for (const r of rows) {
        if (!keys.some((k) => r[k])) continue;
        if (r.heading && r.heading !== lastHeading) {
          flush();
          heading(r.heading);
        }
        lastHeading = r.heading || "";
        if (!continuous && r.section && r.section !== section) {
          heading(r.section);
          section = r.section;
        }
        if (continuous && (flow || layout === "parallel")) {
          keys.forEach((k, i) => {
            if (r[k]) buffer[i].push(clean(r[k]));
          });
        } else {
          const ranges = unique(keys.map((k) => r[k] && r[k + "Range"]));
          const note =
            !continuous && (!separate || keys[0] === (greek ? "greek" : sources[0]))
              ? annotations(r, flags)
              : "";
          blocks.push({
            type: "row",
            keys,
            cells: keys.map((k) => r[k] || ""),
            ref: continuous ? "" : unique([r.ref, ...ranges]).join("  ·  "),
            id: !separate || keys[0] === sources[0] ? r.id : undefined,
            note,
            verification: hasAI && keys.some((k) => isAI(k) && r[k]) ? r.verification : "",
            shared: keys.includes("human") && r.shared ? r.shared : undefined,
            sourceNote: greek && keys.includes("greek") ? r.sourceNote : "",
          });
        }
      }
      flush();
    }
    if (flow) {
      for (const k of sources) {
        if (sources.length > 1) heading(titles[k], k);
        units([k], true);
      }
    } else units(sources, false);
    if (continuous && Object.values(flags).some(Boolean)) {
      for (const r of rows) {
        const note = annotations(r, flags);
        if (note) extra.push({ type: "analysis", ref: r.ref || r.section, text: note });
      }
      if (extra.length) heading("Reading notes and analysis");
    }
    const byline = unique([book.author, book.subtitle]).join("  ·  ");
    return {
      title: book.title,
      byline,
      credits,
      notices,
      sources: selected,
      totals,
      layout,
      continuous,
      annotations: flags,
      blocks: blocks.concat(extra),
      description: [
        sources.length > 1 ? layouts[layout] : "",
        continuous ? "Continuous" : "By passage",
        options.scope === "collection"
          ? "Whole collection"
          : options.scope === "work"
            ? "Whole work"
            : book.scopeLabel,
      ]
        .filter(Boolean)
        .join("  ·  "),
    };
  }

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function button(text, onClick, cls = "ed-button") {
    const btn = el("button", cls, text);
    btn.type = "button";
    btn.addEventListener("click", onClick);
    return btn;
  }
  function render(doc, host, decorate) {
    const page = el("div", "ed-page ed-" + doc.layout + (doc.continuous ? " ed-continuous" : ""));
    const multi = doc.sources.length > 1;
    const parallel = multi && doc.layout === "parallel";
    page.style.setProperty("--ed-count", doc.sources.length);
    if (doc.notices.length) page.append(el("div", "ed-notices", doc.notices.join(" ")));
    const sheet = el("div", "ed-sheet");
    if (parallel || !multi) {
      const legend = el("div", "ed-labels ed-columns");
      for (const c of doc.sources) legend.append(el("div", "ed-source ed-" + c.key, c.label));
      sheet.append(legend);
    }
    let count = 0;
    for (const item of doc.blocks) {
      if (item.type === "heading") {
        sheet.append(el("h3", "ed-heading ed-" + (item.key || "section"), item.text));
        continue;
      }
      const row = el("article", "ed-unit");
      if (item.id) row.id = item.id;
      if (item.ref) row.append(el("div", "ed-ref", item.ref));
      if (item.type === "analysis") {
        row.append(el("div", "ed-analysis", item.text));
      } else {
        const body = el("div", parallel ? "ed-columns" : "ed-lines");
        item.keys.forEach((k, i) => {
          if (!item.cells[i] && !parallel) return;
          const cell = el("div", "ed-cell ed-" + k);
          if (multi && doc.layout === "interlinear") cell.append(el("span", "ed-source", titles[k]));
          const text = el("div", "ed-text", item.cells[i] || "—");
          text.lang = k === "greek" ? "grc" : "en";
          cell.append(text);
          if (k === "greek" && item.sourceNote) cell.append(el("div", "ed-ref", item.sourceNote));
          if (isAI(k) && item.verification && !doc.continuous)
            cell.append(
              el(
                "small",
                "ed-alert",
                item.verification === "mismatch" ? "Different source edition" : "Edition match unverified"
              )
            );
          body.append(cell);
        });
        row.append(body);
        if (item.note) row.append(el("div", "ed-analysis", item.note));
        if (decorate && !doc.continuous) decorate(row, item, doc);
      }
      if (count++ > 8) row.classList.add("ed-later");
      sheet.append(row);
    }
    page.append(sheet);
    const foot = el("footer", "ed-credits");
    for (const c of doc.credits) foot.append(el("div", "", c));
    page.append(foot);
    host.replaceChildren(page);
  }

  function mount(host, config) {
    let book = config.book;
    const scopeLabel = book.scopeLabel || "This section";
    const prefs = { ...config.initial };
    if (!Object.hasOwn(layouts, prefs.layout)) prefs.layout = "parallel";
    if (!Object.hasOwn(formats, prefs.format)) prefs.format = "pdf";
    prefs.continuous = prefs.continuous === true;
    let availableTexts = available(book);
    function resolveSources(src) {
      const chosen = unique(Array.isArray(src) ? src : []).filter((k) => availableTexts.includes(k));
      return chosen.length ? chosen : availableTexts.slice(0, 2);
    }
    let sources = resolveSources(prefs.sources);
    let scope = "section";
    const loaded = new Map();
    let job = null,
      worker = null,
      doc;
    const flags = config.archive ? { ...prefs.annotations } : {};
    const app = el("div", "ed-reader");
    const bar = el("div", "ed-bar");
    const controls = el("div", "ed-controls");
    const status = el("div", "ed-status");
    status.setAttribute("role", "status");
    const summary = el("div", "ed-summary");
    const view = el("div", "ed-view");
    const cancel = button("Cancel", () => {
      stop();
      status.textContent = "Cancelled.";
    });
    const stateRow = el("div", "ed-state");
    stateRow.append(status, cancel);
    cancel.hidden = true;
    bar.append(controls, stateRow);
    app.append(bar, summary, view);
    host.replaceChildren(app);
    function busy(value) {
      controls.inert = value;
      controls.setAttribute("aria-busy", String(value));
      cancel.hidden = !value;
    }
    function stop() {
      if (job) job.abort();
      if (worker) worker.terminate();
      worker = null;
      job = null;
      busy(false);
    }
    function failure(e) {
      stop();
      status.textContent = "Could not finish. " + (e.message || "Please try again.");
    }
    function group(name, cls = "") {
      const n = el("div", "ed-group " + cls);
      n.setAttribute("role", "group");
      n.setAttribute("aria-label", name);
      const choices = el("div", "ed-options");
      n.append(el("span", "ed-caption", name), choices);
      controls.append(n);
      return choices;
    }
    function choose(g, text, active, click) {
      const b = button(text, click);
      b.setAttribute("aria-pressed", String(active));
      g.append(b);
      return b;
    }
    function changeScope(to) {
      if (to === scope) return;
      const apply = (value) => {
        if (!value || !value.rows.length || !available(value).length)
          throw Error("No text was returned for this work.");
        scope = to;
        book = value;
        availableTexts = available(book);
        sources = resolveSources(sources);
        stop();
        refresh();
        config.onScope?.(scope, book);
      };
      if (to === "section") return apply(config.book);
      if (loaded.has(to)) return apply(loaded.get(to));
      const controller = new AbortController();
      job = controller;
      busy(true);
      status.textContent = to === "collection" ? "Loading collection…" : "Loading whole work…";
      const load = to === "collection" ? config.collection : config.whole;
      Promise.resolve()
        .then(() =>
          load(controller.signal, (msg) => {
            if (!controller.signal.aborted) status.textContent = msg;
          })
        )
        .then((value) => {
          if (!controller.signal.aborted) {
            apply(value);
            loaded.set(to, value);
          }
        })
        .catch((e) => {
          if (!controller.signal.aborted) failure(e);
        });
    }
    function download() {
      if (!doc) return;
      const format = prefs.format;
      const parts = [
        book.author,
        book.title,
        scope !== "section" ? "whole" : book.subtitle || scopeLabel,
        sources.join("-"),
        sources.length > 1 ? prefs.layout : "",
        prefs.continuous ? "continuous" : "passages",
      ]
        .filter(Boolean)
        .map((s) =>
          s
            .replace(/[^\p{L}\p{M}\p{N}._-]+/gu, "-")
            .replace(/^-+|-+$/g, "")
            .slice(0, 52)
        )
        .join("_");
      const encoder = new TextEncoder();
      const chars = Array.from(parts);
      while (encoder.encode(chars.join("")).length > 230) chars.pop();
      const file = (chars.join("") || "reading") + "." + format;
      busy(true);
      status.textContent = "Preparing " + formats[format] + "…";
      try {
        worker = new Worker(new URL("writer.js", base));
        worker.onerror = (e) =>
          failure(
            Error(
              e.message || "The offline writer could not load. Use the hosted edition or a local web server."
            )
          );
        worker.onmessage = ({ data }) => {
          if (data.message) {
            status.textContent = data.message;
            return;
          }
          if (data.error) {
            failure(Error(data.error));
            return;
          }
          const url = URL.createObjectURL(data.blob);
          const a = el("a");
          a.href = url;
          a.download = file;
          document.body.append(a);
          a.click();
          a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 120000);
          stop();
          status.textContent = "Download prepared · " + file;
        };
        worker.postMessage({ doc, format });
      } catch (e) {
        failure(e);
      }
    }
    function refresh() {
      const focus = document.activeElement?.dataset.edFocus;
      status.textContent = "";
      controls.replaceChildren();
      if (config.whole) {
        const g = group("Scope");
        choose(g, scopeLabel, scope === "section", () => changeScope("section"));
        choose(g, "Whole work", scope === "work", () => changeScope("work"));
        if (config.collection)
          choose(g, "Whole collection", scope === "collection", () => changeScope("collection"));
      }
      const tg = group("Texts", "ed-texts");
      for (const k of [...sources, ...availableTexts.filter((k) => !sources.includes(k))]) {
        const pos = sources.indexOf(k);
        const wrap = el("div", "ed-chip");
        const b = choose(wrap, titles[k], pos >= 0, () => {
          if (pos >= 0) sources = sources.filter((v) => v !== k);
          else sources = [...sources, k];
          refresh();
        });
        b.dataset.edFocus = k;
        b.disabled = pos >= 0 && sources.length === 1;
        if (pos >= 0 && sources.length > 1) {
          const badge = el("span", "ed-order", pos + 1);
          badge.setAttribute("aria-hidden", "true");
          b.prepend(badge);
        }
        if (pos > 0) {
          const move = button(
            "←",
            () => {
              [sources[pos - 1], sources[pos]] = [sources[pos], sources[pos - 1]];
              refresh();
            },
            "ed-move"
          );
          move.title = "Move " + titles[k] + " earlier";
          move.setAttribute("aria-label", move.title);
          move.dataset.edFocus = "move-" + k;
          wrap.append(move);
        }
        tg.append(wrap);
      }
      if (sources.length > 1) {
        const lg = group("Layout");
        for (const [k, text] of Object.entries(layouts)) {
          const b = choose(lg, text, prefs.layout === k, () => {
            prefs.layout = k;
            refresh();
          });
          b.dataset.edFocus = k;
          b.title = {
            parallel: "Compare texts in columns",
            interlinear: "Stack the selected texts at each passage",
            sequence: "Read each selected text in full before the next",
          }[k];
        }
      }
      const flow = group("Reading");
      choose(flow, "By passage", !prefs.continuous, () => {
        prefs.continuous = false;
        refresh();
      }).dataset.edFocus = "refs";
      choose(flow, "Continuous", prefs.continuous, () => {
        prefs.continuous = true;
        refresh();
      }).dataset.edFocus = "flow";
      if (config.archive) {
        const ag = group("Analysis");
        for (const [k, label] of Object.entries(analysisLabels)) {
          const b = choose(ag, label, !!flags[k], () => {
            flags[k] = !flags[k];
            refresh();
          });
          b.dataset.edFocus = k;
          if (k !== "notes" && !sources.includes("greek")) {
            b.disabled = true;
            b.setAttribute("aria-pressed", "false");
          }
        }
      }
      const out = group("File format", "ed-out");
      const sel = el("select", "ed-select");
      sel.setAttribute("aria-label", "File format");
      for (const [k, name] of Object.entries(formats)) sel.add(new Option(name, k));
      sel.value = prefs.format;
      sel.onchange = () => {
        prefs.format = sel.value;
        remember();
      };
      const save = button("Download", download, "ed-download");
      save.setAttribute("aria-label", "Download");
      out.append(sel, save);
      function remember() {
        config.remember?.({ ...prefs, sources });
      }
      remember();
      const activeFlags = sources.includes("greek") ? { ...flags } : { notes: !!flags.notes };
      doc = compose(book, { ...prefs, sources, scope, annotations: activeFlags });
      summary.textContent = [
        scope !== "section" ? book.title : book.subtitle,
        doc.description,
        doc.sources.map((c) => c.label).join(prefs.layout === "sequence" ? " then " : " + "),
      ]
        .filter(Boolean)
        .join("   ·   ");
      render(doc, view, config.decorate);
      config.changed?.(sources, scope, prefs);
      if (focus)
        Array.from(controls.querySelectorAll("[data-ed-focus]"))
          .find((b) => b.dataset.edFocus === focus)
          ?.focus({ preventScroll: true });
    }
    refresh();
    if (config.startWhole && config.whole) changeScope("work");
    return {
      destroy() {
        stop();
        host.replaceChildren();
      },
      changeScope,
    };
  }
  global.AegeanEditions = { mount, compose, available };
})(window);

/* Public Library adapter. The canonical section list is the work overview,
   never the TOC window, current page number or an inferred sequence of refs. */
(function () {
  "use strict";
  const api = window.AegeanEditions;
  const get = (node, selector) => node.querySelector(selector)?.textContent.trim() || "";
  const root = document.getElementById("reader-root");
  const prefix = document.documentElement.dataset.rootPrefix || "";
  // Previously built shards can be served with updated shared assets.
  const oldNotice = document.querySelector(".edition-notice span");
  if (oldNotice)
    for (const n of oldNotice.childNodes) {
      if (n.nodeType === Node.TEXT_NODE)
        n.textContent = n.textContent.replace("and DOCX/PDF export", "and annotated downloads");
    }
  const search = document.querySelector("#wiki-search-input");
  if (search) search.placeholder = "Search library… (/)";
  const brand = document.querySelector(".brand-mark");
  if (brand && brand.tagName !== "IMG") {
    const img = new Image();
    img.src = prefix + "assets/owl.png";
    img.alt = "";
    img.className = "brand-mark";
    brand.replaceWith(img);
  }
  if (!document.querySelector('link[rel="icon"]')) {
    const link = document.createElement("link");
    link.rel = "icon";
    link.href = prefix + "assets/owl.png";
    document.head.append(link);
  }
  const firstLink = document.querySelector("#contents + ol > li > a");
  if (firstLink && !root && document.querySelector(".infobox")) {
    const start = document.querySelector(".wiki-article-grid .btn-accent");
    if (start) {
      const link = document.createElement("a");
      link.href = firstLink.getAttribute("href") + "?scope=work";
      link.textContent = "Read or download whole work";
      link.className = "btn ed-whole-link";
      start.after(link);
    }
  }
  function readRows(sheet) {
    const nodes = sheet.matches("article.passage-row")
      ? [sheet]
      : sheet.querySelectorAll("article.passage-row");
    return Array.from(nodes, (node) => {
      const label = get(node, ".tr-label-human"),
        aiLabel = get(node, ".tr-label-ai");
      const previous = node.previousElementSibling;
      const variant = node.closest("details.card");
      const verification = node.querySelector(".badge-verify-diff")
        ? "mismatch"
        : node.querySelector(".badge-verify-unchecked")
          ? "unverified"
          : "";
      return {
        id: node.id,
        ref: get(node, ".passage-ref code") || get(node, ".passage-ref span").replace(/^#\s*/, ""),
        greek: get(node, ".greek-text:not(.greek-unavailable)"),
        human: get(node, ".tr-human .en-text"),
        ai: get(node, ".tr-ai .en-text"),
        humanRange:
          node.querySelector(".tr-label-human")?.dataset.range ?? label.split(" · ").slice(1).join(" · "),
        aiRange:
          node.querySelector(".tr-label-ai")?.dataset.range ?? aiLabel.split(" · ").slice(2).join(" · "),
        shared: get(node, ".card-sub.tr-human a"),
        sourceNote: get(node, ".col-grc .card-sub"),
        heading: previous?.matches(".source-heading")
          ? previous.textContent.trim()
          : variant && node === variant.querySelector("article")
            ? get(variant, "summary")
            : "",
        verification,
      };
    });
  }
  function metaForPage() {
    if (root.dataset.edition) return JSON.parse(root.dataset.edition);
    return {
      title: get(document, "h1 em") || get(document, "h1"),
      author: get(document, "h1").split(" — ")[0],
      edition: get(document, "h1 + .badge-row .badge"),
      human: get(document, "h1 + .badge-row .badge-human"),
      ai: get(root, ".ai-banner code"),
    };
  }
  function toc(index) {
    const entries = Array.from(index.querySelectorAll("#contents + ol > li"), (li) => {
      const file = li.querySelector("a")?.getAttribute("href") || "";
      const n = Number((get(li, ".card-sub").match(/\(([\d,]+) passages?/)?.[1] || "").replaceAll(",", ""));
      if (!/^[\w.-]+\.html$/.test(file) || !n)
        throw Error("Incomplete work contents. No partial file was created.");
      return { file, n, title: get(li, "a") };
    });
    if (
      entries.length !==
        Number(
          get(index, "#contents")
            .match(/[\d,]+/)?.[0]
            ?.replaceAll(",", "")
        ) ||
      new Set(entries.map((e) => e.file)).size !== entries.length
    )
      throw Error("Section list is incomplete.");
    return entries;
  }
  async function page(file, signal) {
    const response = await fetch(new URL(file, location.href), { signal, credentials: "same-origin" });
    if (!response.ok) throw Error("Unable to load " + file + " (" + response.status + ").");
    return new DOMParser().parseFromString(await response.text(), "text/html");
  }
  if (root) {
    const sheet = root.querySelector(".passage-sheet");
    const heading = document.querySelector("h1");
    const sectionTitle = heading.lastChild;
    const suffix = sectionTitle.textContent;
    const meta = metaForPage();
    const book = {
      ...meta,
      subtitle: get(document, ".breadcrumbs > span:last-child"),
      scopeLabel: "This section",
      url: location.origin + location.pathname,
      rows: readRows(sheet),
    };
    if (!api.available(book).length) return;
    const original = new Map(Array.from(sheet.querySelectorAll("article.passage-row"), (n) => [n.id, n]));
    const file = decodeURIComponent(location.pathname.split("/").pop());
    async function whole(signal, progress) {
      const index = await page("index.html", signal);
      const entries = toc(index);
      if (!entries.some((e) => e.file === file)) throw Error("This page is outside the work contents.");
      const info = Object.fromEntries(
        Array.from(index.querySelectorAll(".infobox-table tr"), (n) => [get(n, "th"), get(n, "td")])
      );
      const output = new Array(entries.length);
      let next = 0,
        complete = 0;
      async function load() {
        while (next < entries.length) {
          const i = next++,
            entry = entries[i],
            current = entry.file === file;
          const source = current ? null : await page(entry.file, signal);
          const element = source?.querySelector("#reader-root .passage-sheet");
          const pageKey = source?.querySelector("#reader-root")?.dataset.edition;
          if (
            !current &&
            (!element ||
              get(source, "h1 em") !== meta.title.trim() ||
              (pageKey && meta.identifier && JSON.parse(pageKey).identifier !== meta.identifier))
          ) {
            throw Error("Unexpected edition at " + entry.file + ". Reload and retry.");
          }
          const part = current ? book.rows : readRows(element);
          if (part.length !== entry.n)
            throw Error("Missing passages in " + entry.title + ". No partial file was created.");
          output[i] = part.map((row, j) => ({
            ...row,
            section: entry.title,
            id: current ? row.id : "ed-" + i + "-" + j,
          }));
          progress("Loading whole work · " + ++complete + " of " + entries.length + " sections");
        }
      }
      await Promise.all(Array.from({ length: Math.min(4, entries.length) }, load));
      return {
        ...book,
        rows: output.flat(),
        subtitle: "",
        url: new URL("index.html", location.href).href,
        edition: info["Greek Edition Credit"] || info["Edition License"] || book.edition,
        human: book.human && root.dataset.edition ? book.human : info["Human Translation"] || book.human,
        ai: info["AI Draft Model"] || book.ai,
        identifier: book.identifier || info["Edition Source"] || info["Catalog ID"],
      };
    }
    const host = document.createElement("div");
    root.querySelector(".reader-toolbar")?.remove();
    const banner = root.querySelector(".ai-banner");
    if (banner) banner.hidden = true;
    root.classList.remove(
      "reader-mode-human",
      "reader-mode-ai",
      "reader-greek-only",
      "reader-translation-only"
    );
    sheet.replaceWith(host);
    const key = "agl:reading:" + new URL(".", location.href).pathname;
    let initial;
    try {
      initial = JSON.parse(sessionStorage.getItem(key) || "null");
    } catch {}
    function decorate(row, item) {
      const src = original.get(item.id);
      if (!src) return;
      if (item.keys.includes("greek")) {
        const details = src.querySelector("details.study-notes");
        if (details) row.append(details.cloneNode(true));
      }
      if (item.keys.includes("ai")) {
        const report = src.querySelector("a.ai-report-link");
        if (report) {
          const link = report.cloneNode(true);
          link.dataset.greek = get(src, ".greek-text");
          link.dataset.english = get(src, ".tr-ai .en-text");
          row.append(link);
        }
      }
      if (item.shared && item.keys.includes("human")) {
        const shared = src.querySelector(".card-sub.tr-human");
        if (shared) row.append(shared.cloneNode(true));
      }
    }
    api.mount(host, {
      book,
      whole,
      initial,
      decorate,
      startWhole: new URLSearchParams(location.search).get("scope") === "work",
      remember(value) {
        try {
          sessionStorage.setItem(key, JSON.stringify(value));
        } catch {}
      },
      onScope(scope) {
        const full = scope === "work";
        sectionTitle.textContent = full ? "" : suffix;
        const active = root.querySelector(".toc-list .current, .toc-list .ed-current-section");
        if (active) {
          active.classList.toggle("current", !full);
          active.classList.toggle("ed-current-section", full);
        }
        root.querySelectorAll(".chapter-nav,.chapter-nav ~ section").forEach((n) => {
          n.hidden = full;
        });
        const crumb = document.querySelector(".breadcrumbs > span:last-child");
        if (crumb) crumb.textContent = full ? "Whole work" : book.subtitle;
        const url = new URL(location.href);
        if (full) url.searchParams.set("scope", "work");
        else url.searchParams.delete("scope");
        history.replaceState(history.state, "", url);
      },
    });
  }
  // Each documentary papyrus is its own work, even on a multi-item catalogue page.
  const papyri = document.getElementById("papyri-sheet");
  if (papyri)
    for (const node of papyri.querySelectorAll("article.passage-row")) {
      const toggle = document.createElement("button");
      toggle.type = "button";
      toggle.className = "btn";
      toggle.textContent = "Read & download";
      node.querySelector(".passage-ref").append(" ", toggle);
      toggle.addEventListener("click", () => {
        const modal = document.createElement("dialog");
        modal.className = "ed-dialog";
        const bar = document.createElement("div");
        bar.className = "ed-dialog-head";
        const title = document.createElement("h2");
        title.textContent = get(node, ".passage-ref strong");
        const close = document.createElement("button");
        close.className = "ed-button";
        close.textContent = "Close";
        close.onclick = () => modal.close();
        bar.append(title, close);
        const content = document.createElement("div");
        content.className = "ed-dialog-body";
        modal.append(bar, content);
        document.body.append(modal);
        const rows = readRows(node);
        rows[0].humanRange = ""; // Papyrus labels include translator and license, not a span.
        const reader = api.mount(content, {
          book: {
            title: title.textContent,
            identifier: rows[0].ref,
            rows,
            scopeLabel: "Whole document",
            url: location.origin + location.pathname + "#" + node.id,
            edition: "Papyri.info · DDbDP",
            human: [get(node, ".tr-label-human"), get(node, ".tr-human .card-sub")]
              .filter(Boolean)
              .join(" · "),
            ai: get(node, ".tr-label-ai"),
          },
        });
        modal.onclose = () => {
          reader.destroy();
          modal.remove();
        };
        modal.showModal();
      });
    }
})();
