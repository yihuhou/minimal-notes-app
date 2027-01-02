(function (root, factory) {
  "use strict";
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.MinimalNotesMinutes = factory();
})(typeof window === "object" ? window : globalThis, function () {
  "use strict";

  function createRenderer({ escapeHtml, getMinutesDisplayBody, getMath }) {
    const minutesFormulaCache = new Map();

    function renderMinutesFormula(formula, raw, displayMode) {
      const tex = formula.trim();
      if (!tex || tex.length > 10000 || !getMath()) { return escapeHtml(raw); }
      const key = (displayMode ? "display:" : "inline:") + tex;
      let rendered = minutesFormulaCache.get(key);
      if (!rendered) {
        try {
          rendered = getMath().renderToString(tex, {
            output: "mathml", displayMode: displayMode, trust: false,
            throwOnError: true, strict: "ignore", maxSize: 10, maxExpand: 500
          });
        } catch (error) { return escapeHtml(raw); }
        if (minutesFormulaCache.size >= 256) {
          minutesFormulaCache.delete(minutesFormulaCache.keys().next().value);
        }
        minutesFormulaCache.set(key, rendered);
      }
      return '<span class="minutes-math' + (displayMode ? " minutes-math-display" : "") + '">' + rendered + "</span>";
    }

    function minutesFormulaAtEscapedDelimiter(source, offset) {
      let i = offset;
      while (i > 0 && source[i - 1] === "\\") { i--; }
      return (offset - i) % 2 === 1;
    }

    function renderMinutesInline(text) {
      const source = String(text || "");
      const pattern = /(\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([^\n]+?)\\\)|\$(?![\s$])((?:[^$\\\n]|\\[^\n])+?)\$(?![$\d]))|\*\*([^*\n]+)\*\*|`([^`\n]+)`|\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)|(?<![A-Za-z0-9*])\*(?![\s*])([^*\n]+?)(?<![\\\s])\*(?![A-Za-z0-9*])/g;
      const parts = [];
      let previous = 0, match;
      while ((match = pattern.exec(source))) {
        if (match[1] !== undefined &&
          (minutesFormulaAtEscapedDelimiter(source, match.index) ||
            (match[5] !== undefined && (source[match.index - 1] === "$" || /\s$/.test(match[5]))))) {
          pattern.lastIndex = match.index + 1;
          continue;
        }
        if (match[10] !== undefined && minutesFormulaAtEscapedDelimiter(source, match.index)) {
          pattern.lastIndex = match.index + 1;
          continue;
        }
        parts.push(escapeHtml(source.slice(previous, match.index)));
        if (match[1] !== undefined) {
          const tex = match[2] ?? match[3] ?? match[4] ?? match[5];
          parts.push(renderMinutesFormula(tex, match[0], match[2] !== undefined || match[3] !== undefined));
        } else if (match[6] !== undefined) {
          parts.push("<strong>" + renderMinutesInline(match[6]) + "</strong>");
        } else if (match[7] !== undefined) {
          parts.push("<code>" + escapeHtml(match[7]) + "</code>");
        } else if (match[10] !== undefined) {
          parts.push("<em>" + renderMinutesInline(match[10]) + "</em>");
        } else {
          try {
            const url = new URL(match[9]);
            if (url.protocol !== "https:" && url.protocol !== "http:") { throw new Error("Unsupported link"); }
            parts.push('<a href="' + escapeHtml(url.href) + '" target="_blank" rel="noopener noreferrer">' + escapeHtml(match[8]) + "</a>");
          } catch (error) { parts.push(escapeHtml(match[0])); }
        }
        previous = pattern.lastIndex;
      }
      parts.push(escapeHtml(source.slice(previous)));
      return parts.join("");
    }

    function renderMinutesBodyHtml(body) {
      const parts = [], lists = [], paragraph = [];
      const flushParagraph = function () {
        if (paragraph.length) { parts.push("<p>" + renderMinutesInline(paragraph.join("\n")) + "</p>"); paragraph.length = 0; }
      };
      const closeList = function () {
        const list = lists.pop();
        parts.push((list.itemOpen ? "</li>" : "") + "</" + list.tag + ">");
      };
      const closeLists = function () { while (lists.length) { closeList(); } };
      const lines = getMinutesDisplayBody(body).split("\n");
      let displayThrough = -1;
      lines.forEach(function (line, index) {
        if (index <= displayThrough) { return; }
        const standalone = line.trim();
        if (standalone === "$$" || standalone === "\\[") {
          const close = standalone === "$$" ? "$$" : "\\]";
          let end = index + 1;
          while (end < lines.length && lines[end].trim() !== close) { end++; }
          if (end < lines.length) {
            flushParagraph(); closeLists();
            const tex = lines.slice(index + 1, end).join("\n");
            const raw = lines.slice(index, end + 1).join("\n");
            parts.push("<p>" + renderMinutesFormula(tex, raw, true) + "</p>");
            displayThrough = end;
            return;
          }
        }
        if (!line.trim()) { flushParagraph(); closeLists(); return; }
        const heading = line.match(/^\s{0,3}(#{1,4})\s+(.+)$/);
        if (heading) {
          flushParagraph(); closeLists();
          const tag = "h" + Math.min(6, heading[1].length + 2);
          parts.push("<" + tag + ">" + renderMinutesInline(heading[2]) + "</" + tag + ">");
          return;
        }
        const item = line.match(/^(\s*)(?:(\d+)[.)、]|([-*+]))\s+(.+)$/);
        if (item) {
          flushParagraph();
          const indent = item[1].replace(/\t/g, "    ").length;
          const tag = item[2] ? "ol" : "ul";
          while (lists.length && (lists[lists.length - 1].indent > indent
            || (lists[lists.length - 1].indent === indent && lists[lists.length - 1].tag !== tag))) { closeList(); }
          let list = lists[lists.length - 1];
          if (!list || list.indent < indent) {
            parts.push("<" + tag + (tag === "ol" ? ' start="' + item[2] + '"' : "") + ">");
            list = { indent: indent, tag: tag, itemOpen: false }; lists.push(list);
          }
          if (list.itemOpen) { parts.push("</li>"); }
          parts.push("<li" + (tag === "ol" ? ' value="' + item[2] + '"' : "") + ">" + renderMinutesInline(item[4]));
          list.itemOpen = true;
          return;
        }
        if (lists.length && line.match(/^\s*/)[0].replace(/\t/g, "    ").length > lists[lists.length - 1].indent) {
          parts.push("<br>" + renderMinutesInline(line.trim())); return;
        }
        closeLists(); paragraph.push(line);
      });
      flushParagraph(); closeLists();
      return parts.join("");
    }

    return { renderMinutesInline, renderMinutesBodyHtml };
  }

  return { createRenderer };
});
