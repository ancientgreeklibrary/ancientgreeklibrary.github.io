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

  // 3. Reader layout, text-view & translation-source toggles (independent axes)
  var reader = document.getElementById("reader-root");
  if (reader) {
    var layoutGroup = reader.querySelector('[aria-label="Reading layout"]');
    if (layoutGroup && !layoutGroup.querySelector('[data-layout-mode="continuous"]')) {
      var contBtn = document.createElement("button");
      contBtn.className = "btn";
      contBtn.type = "button";
      contBtn.setAttribute("data-layout-mode", "continuous");
      contBtn.textContent = "Continuous";
      layoutGroup.appendChild(contBtn);
    }
    var sourceBtns = Array.prototype.slice.call(
      reader.querySelectorAll('[data-tr-mode="human"], [data-tr-mode="both"], [data-tr-mode="ai"]')
    );
    var filterBtns = Array.prototype.slice.call(
      reader.querySelectorAll('[data-tr-mode="greek"], [data-tr-mode="translation"]')
    );
    var layoutBtns = Array.prototype.slice.call(reader.querySelectorAll("[data-layout-mode]"));
    var passageRows = reader.querySelectorAll(".passage-row");
    var refSpans = reader.querySelectorAll(".passage-ref span");
    var aiBanner = reader.querySelector(".ai-banner");
    var hasSourceBtns = sourceBtns.length > 0;
    var hasTranslationBtn = !!reader.querySelector('[data-tr-mode="translation"]');
    var hasHumanBtn = !!reader.querySelector('[data-tr-mode="human"]');
    var hasAiBtn = !!reader.querySelector('[data-tr-mode="ai"]');

    // Insert a subtle visual hairline separator between Source and Filter pills if grouped together
    if (sourceBtns.length > 0 && filterBtns.length > 0) {
      var firstFilter = filterBtns[0];
      if (
        firstFilter.parentElement === sourceBtns[0].parentElement &&
        !(firstFilter.previousElementSibling && firstFilter.previousElementSibling.classList.contains("reader-toolbar-sep"))
      ) {
        var sep = document.createElement("span");
        sep.className = "reader-toolbar-sep";
        sep.setAttribute("aria-hidden", "true");
        firstFilter.parentElement.insertBefore(sep, firstFilter);
      }
    }

    var activeSource = reader.classList.contains("reader-mode-ai")
      ? "ai"
      : (reader.classList.contains("reader-mode-both")
          ? "both"
          : (hasHumanBtn ? "human" : (hasAiBtn ? "ai" : "")));
    var textFilter = reader.classList.contains("reader-greek-only")
      ? "greek"
      : (reader.classList.contains("reader-translation-only") ? "translation" : "parallel");
    var currentLayout = reader.classList.contains("reader-continuous")
      ? "continuous"
      : (reader.classList.contains("reader-stacked") ? "stacked" : "side");

    function syncRefPrefix(isContinuous) {
      refSpans.forEach(function (sp) {
        var orig = sp.getAttribute("data-orig-ref");
        if (orig === null) {
          orig = sp.textContent || "";
          sp.setAttribute("data-orig-ref", orig);
        }
        sp.textContent = isContinuous ? orig.replace(/^#\s*/, "") : orig;
      });
    }
    function syncEmptyTranslationRows(isTranslationOnly, src) {
      passageRows.forEach(function (row) {
        if (!isTranslationOnly) {
          row.classList.remove("tr-empty");
          return;
        }
        var hasVis = src === "human"
          ? !!row.querySelector(".tr-human")
          : (src === "ai" ? !!row.querySelector(".tr-ai") : !!row.querySelector(".tr-block"));
        row.classList.toggle("tr-empty", !hasVis);
      });
    }
    function renderReaderState() {
      // Continuous mode displays one clean stream; if Compare was active, step cleanly to Human
      if (currentLayout === "continuous" && textFilter === "translation" && activeSource === "both") {
        activeSource = hasHumanBtn ? "human" : "ai";
      }
      reader.classList.remove(
        "reader-mode-human",
        "reader-mode-ai",
        "reader-mode-both",
        "reader-greek-only",
        "reader-translation-only",
        "reader-stacked",
        "reader-continuous"
      );
      if (activeSource) {
        reader.classList.add("reader-mode-" + activeSource);
      }
      if (textFilter === "greek") {
        reader.classList.add("reader-greek-only");
      } else if (textFilter === "translation") {
        reader.classList.add("reader-translation-only");
      }
      if (currentLayout === "stacked") {
        reader.classList.add("reader-stacked");
      } else if (currentLayout === "continuous") {
        reader.classList.add("reader-continuous");
      }

      syncRefPrefix(currentLayout === "continuous");
      syncEmptyTranslationRows(textFilter === "translation", activeSource || "human");

      // Exploratory AI Draft Notice is ONLY shown when AI translation text is actually on screen
      if (aiBanner) {
        var aiVisible = textFilter !== "greek" && (activeSource === "ai" || activeSource === "both");
        aiBanner.hidden = !aiVisible;
      }

      // Source button stays visibly active across Greek Only, Translation Only, and Continuous
      sourceBtns.forEach(function (b) {
        var isAct = b.getAttribute("data-tr-mode") === activeSource;
        b.classList.toggle("active", isAct);
        b.setAttribute("aria-pressed", isAct ? "true" : "false");
      });
      filterBtns.forEach(function (b) {
        var isAct = b.getAttribute("data-tr-mode") === textFilter;
        b.classList.toggle("active", isAct);
        b.setAttribute("aria-pressed", isAct ? "true" : "false");
      });
      layoutBtns.forEach(function (b) {
        var isAct = b.getAttribute("data-layout-mode") === currentLayout;
        b.classList.toggle("active", isAct);
        b.setAttribute("aria-pressed", isAct ? "true" : "false");
      });
    }

    sourceBtns.forEach(function (btn) {
      btn.addEventListener("click", function () {
        var src = btn.getAttribute("data-tr-mode") || "human";
        activeSource = src;
        // Dual-translation Compare does not merge into Continuous stream
        if (src === "both" && currentLayout === "continuous") {
          currentLayout = "side";
        }
        // Clicking a translation source from Greek Only brings back English:
        // stay in a clean Continuous stream if Continuous is active, else Greek + English
        if (textFilter === "greek") {
          textFilter = currentLayout === "continuous" ? "translation" : "parallel";
        }
        renderReaderState();
      });
    });

    filterBtns.forEach(function (btn) {
      btn.addEventListener("click", function () {
        var mode = btn.getAttribute("data-tr-mode") || "greek";
        if (mode === "greek") {
          if (textFilter === "greek" && hasSourceBtns && currentLayout !== "continuous") {
            textFilter = "parallel";
          } else {
            textFilter = "greek";
          }
        } else if (mode === "translation") {
          if (textFilter === "translation" && currentLayout !== "continuous") {
            textFilter = "parallel";
          } else {
            textFilter = "translation";
          }
        }
        renderReaderState();
      });
    });

    layoutBtns.forEach(function (btn) {
      btn.addEventListener("click", function () {
        var lay = btn.getAttribute("data-layout-mode") || "side";
        var wasContinuous = currentLayout === "continuous";
        currentLayout = lay;
        if (lay === "continuous") {
          if (textFilter === "parallel") {
            textFilter = hasTranslationBtn ? "translation" : "greek";
          }
        } else if (wasContinuous && hasSourceBtns) {
          // Returning from Continuous to Side-by-Side / Stacked restores Greek + English view
          textFilter = "parallel";
        }
        renderReaderState();
      });
    });

    // Apply initial state immediately so .ai-banner hidden property matches default mode
    renderReaderState();
  }
  document.addEventListener("click", function (ev) {
    var a = ev.target && ev.target.closest ? ev.target.closest("a.ai-report-link") : null;
    if (!a) return;
    var row = a.closest(".passage-row");
    if (!row) return;
    var wid = a.getAttribute("data-report-work") || "";
    var ref = a.getAttribute("data-report-ref") || "";
    var grcEl = row.querySelector(".greek-text");
    var aiEl = row.querySelector(".tr-ai .en-text");
    var grc = grcEl ? grcEl.textContent.trim().slice(0, 500) : "";
    var ai = aiEl ? aiEl.textContent.trim().slice(0, 500) : "";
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
