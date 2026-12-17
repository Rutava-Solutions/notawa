function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function isSafeUrl(raw: string, allowDataImage = false): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith("javascript:") ||
    lower.startsWith("vbscript:") ||
    lower.startsWith("data:text/html")
  ) {
    return false;
  }
  if (lower.startsWith("note-img://")) {
    return allowDataImage && /^note-img:\/\/[a-zA-Z0-9._-]+$/i.test(trimmed);
  }
  if (lower.startsWith("data:")) {
    return allowDataImage && /^data:image\/(png|jpeg|jpg|gif|webp|avif|bmp|svg\+xml);base64,/i.test(trimmed);
  }
  return true;
}

function escapeAttrUrl(url: string, allowDataImage = false): string {
  const trimmed = url.trim();
  if (isSafeUrl(trimmed, allowDataImage)) {
    return escapeHtml(trimmed);
  }
  return "#";
}

const SAFE_TAGS = new Set([
  "div",
  "p",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "span",
  "br",
  "hr",
  "strong",
  "b",
  "em",
  "i",
  "u",
  "s",
  "del",
  "strike",
  "mark",
  "code",
  "kbd",
  "sub",
  "sup",
  "a",
  "img",
  "ul",
  "ol",
  "li",
  "blockquote",
  "pre",
  "table",
  "thead",
  "tbody",
  "tfoot",
  "tr",
  "th",
  "td",
  "details",
  "summary",
  "figure",
  "figcaption",
  "section",
  "article",
  "aside",
  "header",
  "footer",
  "center",
  "input",
]);

const DROP_COMPLETELY_TAGS = new Set([
  "script",
  "style",
  "iframe",
  "object",
  "embed",
  "link",
  "meta",
  "base",
  "form",
  "svg",
  "math",
]);

const SAFE_ATTRS = new Set([
  "align",
  "alt",
  "title",
  "width",
  "height",
  "colspan",
  "rowspan",
  "open",
  "start",
  "checked",
  "disabled",
  "class",
  "data-note-asset",
]);

function sanitizeStyleString(raw: string): string {
  const allowedProps = new Set([
    "text-align",
    "color",
    "background-color",
    "font-size",
    "font-weight",
    "font-style",
    "padding",
    "margin",
    "max-width",
    "width",
    "height",
    "border",
    "border-radius",
  ]);
  const cleanDecls: string[] = [];
  for (const part of raw.split(";")) {
    const colon = part.indexOf(":");
    if (colon <= 0) continue;
    const prop = part.slice(0, colon).trim().toLowerCase();
    const val = part.slice(colon + 1).trim();
    if (!allowedProps.has(prop)) continue;
    if (/url\s*\(|expression\s*\(|javascript:/i.test(val)) continue;
    cleanDecls.push(`${prop}: ${val}`);
  }
  return cleanDecls.join("; ");
}

function sanitizeNode(node: Node, doc: Document): Node | null {
  if (node.nodeType === Node.TEXT_NODE) {
    return doc.createTextNode(node.textContent ?? "");
  }
  if (node.nodeType !== Node.ELEMENT_NODE) {
    return null;
  }
  const srcEl = node as HTMLElement;
  const tag = srcEl.tagName.toLowerCase();

  if (DROP_COMPLETELY_TAGS.has(tag)) {
    return null;
  }

  if (!SAFE_TAGS.has(tag)) {
    const frag = doc.createDocumentFragment();
    for (const child of Array.from(srcEl.childNodes)) {
      const cleanChild = sanitizeNode(child, doc);
      if (cleanChild) frag.appendChild(cleanChild);
    }
    return frag;
  }

  if (tag === "input" && (srcEl.getAttribute("type") ?? "").toLowerCase() !== "checkbox") {
    return null;
  }

  const outEl = doc.createElement(tag);

  for (const attr of Array.from(srcEl.attributes)) {
    const name = attr.name.toLowerCase();
    const val = attr.value;
    if (name.startsWith("on")) continue;

    if (name === "href" && tag === "a") {
      if (isSafeUrl(val, false)) {
        outEl.setAttribute("href", val.trim());
        outEl.setAttribute("target", "_blank");
        outEl.setAttribute("rel", "noreferrer noopener");
      }
      continue;
    }

    if (name === "src" && tag === "img") {
      if (isSafeUrl(val, true)) {
        outEl.setAttribute("src", val.trim());
      }
      continue;
    }

    if (name === "type" && tag === "input") {
      outEl.setAttribute("type", "checkbox");
      continue;
    }

    if (name === "style") {
      const cleanStyle = sanitizeStyleString(val);
      if (cleanStyle) outEl.setAttribute("style", cleanStyle);
      continue;
    }

    if (SAFE_ATTRS.has(name)) {
      outEl.setAttribute(name, val);
    }
  }

  // Upgrade simple nested markdown inside HTML block elements (e.g. <p>**bold**</p>)
  for (const child of Array.from(srcEl.childNodes)) {
    const cleanChild = sanitizeNode(child, doc);
    if (cleanChild) outEl.appendChild(cleanChild);
  }

  return outEl;
}

export function sanitizeHtmlFragment(rawHtml: string): string {
  if (typeof DOMParser === "undefined") {
    return escapeHtml(rawHtml);
  }
  const parser = new DOMParser();
  const parsed = parser.parseFromString(`<body>${rawHtml}</body>`, "text/html");
  const container = parsed.createElement("div");
  for (const child of Array.from(parsed.body.childNodes)) {
    const clean = sanitizeNode(child, parsed);
    if (clean) container.appendChild(clean);
  }
  return container.innerHTML;
}

const INLINE_HTML_RE =
  /<\/?(?:strong|b|em|i|u|s|del|strike|mark|kbd|sub|sup|code|span|a|img|br)(?:\s+[^<>]*)?\/?>/gi;

function renderInlineMarkdown(text: string): string {
  const tokens: string[] = [];
  const stash = (html: string) => {
    const idx = tokens.length;
    tokens.push(html);
    return `\u0000TOK${idx}\u0000`;
  };

  // Strip inline HTML comments
  let working = text.replace(/<!--[\s\S]*?-->/g, "");

  // 1. Stash inline code first so HTML/Markdown syntax inside backticks stays literal
  working = working.replace(/`([^`]+)`/g, (_, code: string) =>
    stash(`<code>${escapeHtml(code)}</code>`)
  );

  // 2. Stash autolinks <https://...> / <mailto:...>
  working = working.replace(/<((?:https?:\/\/|mailto:)[^\s>]+)>/gi, (_, url: string) => {
    const safe = escapeAttrUrl(url);
    return stash(`<a href="${safe}" target="_blank" rel="noreferrer noopener">${escapeHtml(url)}</a>`);
  });

  // 3. Stash safe inline HTML tags so they render cleanly instead of escaping
  working = working.replace(INLINE_HTML_RE, (rawTag: string) => {
    if (/^<br\s*\/?>$/i.test(rawTag)) {
      return stash("<br>");
    }
    if (/^<\//.test(rawTag)) {
      const tagName = rawTag.replace(/^<\/\s*([a-z0-9]+).*$/i, "$1").toLowerCase();
      return stash(`</${tagName}>`);
    }
    // Extract single opening/self-closing tag via sanitizer
    const sanitized = sanitizeHtmlFragment(rawTag);
    // Keep only the opening tag wrapper when non-void so inner text keeps formatting
    const openMatch = /^<([a-z0-9]+)(\s[^>]*)?>/i.exec(sanitized);
    if (!openMatch) return "";
    if (/^<img\b/i.test(rawTag)) {
      return stash(sanitized);
    }
    return stash(`<${openMatch[1]}${openMatch[2] ?? ""}>`);
  });

  // 4. Stash backslash escapes (\*, \_, \`, etc.)
  working = working.replace(/\\([\\`*_{}[\]()#+\-.!|>~])/g, (_, ch: string) =>
    stash(escapeHtml(ch))
  );

  // 5. Markdown images ![alt](url) BEFORE links [label](url)
  working = working.replace(
    /!\[([^\]]*)\]\(([^)\s]+(?:\s+"[^"]*")?)\)/g,
    (_, alt: string, hrefRaw: string) => {
      const src = hrefRaw.replace(/\s+"[^"]*"$/, "");
      return stash(`<img src="${escapeAttrUrl(src, true)}" alt="${escapeHtml(alt)}" />`);
    }
  );

  // 6. Escape remaining raw angle brackets / ampersands in plain text
  working = escapeHtml(working);

  // 7. Markdown links [label](url)
  working = working.replace(
    /\[([^\]]+)\]\(([^)\s]+(?:\s+"[^"]*")?)\)/g,
    (_, label: string, hrefRaw: string) => {
      const href = hrefRaw.replace(/\s+"[^"]*"$/, "");
      return `<a href="${escapeAttrUrl(href)}" target="_blank" rel="noreferrer noopener">${label}</a>`;
    }
  );

  // 8. Bold + italic, bold, strike, italic
  working = working.replace(/\*\*\*([^\n*]+?)\*\*\*/g, "<strong><em>$1</em></strong>");
  working = working.replace(/\*\*([^\n*]+?)\*\*/g, "<strong>$1</strong>");
  working = working.replace(/__([^\n_]+?)__/g, "<strong>$1</strong>");
  working = working.replace(/~~([^\n~]+?)~~/g, "<del>$1</del>");
  working = working.replace(/(^|[^\w*])\*([^\n*]+?)\*(?!\*)/g, "$1<em>$2</em>");
  working = working.replace(/(^|[^\w_])_([^\n_]+?)_(?!_)/g, "$1<em>$2</em>");

  return working.replace(/\u0000TOK(\d+)\u0000/g, (_, idxStr: string) => {
    return tokens[Number(idxStr)] ?? "";
  });
}

function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  const cells: string[] = [];
  let cur = "";
  for (let i = 0; i < trimmed.length; i++) {
    if (trimmed[i] === "\\" && trimmed[i + 1] === "|") {
      cur += "|";
      i++;
    } else if (trimmed[i] === "|") {
      cells.push(cur.trim());
      cur = "";
    } else {
      cur += trimmed[i];
    }
  }
  cells.push(cur.trim());
  return cells;
}

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes("|")) return false;
  const cells = splitTableRow(trimmed);
  return cells.length > 0 && cells.every((c) => /^:?-{1,}:?$/.test(c));
}

const BLOCK_HTML_OPEN_RE =
  /^\s*<(div|center|details|summary|table|figure|figcaption|section|article|aside|header|footer|p|h[1-6]|ul|ol|blockquote|pre|img|hr|br)\b[^>]*>/i;

const VOID_OR_SELF_CLOSING_RE =
  /^\s*<(?:img|hr|br)\b[^>]*\/?>\s*$/i;

function isBlockStart(line: string, nextLine?: string): boolean {
  if (/^\s*(?:```|~~~)/.test(line)) return true;
  if (/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)) return true;
  if (/^#{1,6}\s+/.test(line)) return true;
  if (/^\s*>\s?/.test(line)) return true;
  if (/^\s*[-*+]\s+/.test(line)) return true;
  if (/^\s*\d+[.)]\s+/.test(line)) return true;
  if (BLOCK_HTML_OPEN_RE.test(line)) return true;
  if (/^\s*<!--/.test(line)) return true;
  if (nextLine && line.includes("|") && isTableSeparator(nextLine)) return true;
  return false;
}

interface ListItemParsed {
  indent: number;
  ordered: boolean;
  isTask: boolean;
  checked: boolean;
  htmlContent: string;
}

function buildNestedListHtml(items: ListItemParsed[], startIndex = 0, baseIndent = 0): {
  html: string;
  nextIndex: number;
} {
  if (startIndex >= items.length) return { html: "", nextIndex: startIndex };
  const first = items[startIndex];
  const tag = first.ordered ? "ol" : "ul";
  const hasTasks = !first.ordered && items.slice(startIndex).some((it) => it.indent === baseIndent && it.isTask);
  let html = `<${tag}${hasTasks ? ' class="contains-task-list"' : ""}>`;
  let i = startIndex;

  while (i < items.length) {
    const item = items[i];
    if (item.indent < baseIndent) break;
    if (item.indent > baseIndent) {
      // Nested child list belongs inside previous <li>
      const nested = buildNestedListHtml(items, i, item.indent);
      if (html.endsWith("</li>")) {
        html = html.slice(0, -5) + nested.html + "</li>";
      } else {
        html += nested.html;
      }
      i = nested.nextIndex;
      continue;
    }

    if (item.ordered !== first.ordered) break;

    if (item.isTask) {
      html += `<li data-task="true"><input type="checkbox"${item.checked ? " checked" : ""} /> <span>${item.htmlContent}</span></li>`;
    } else {
      html += `<li>${item.htmlContent}</li>`;
    }
    i++;
  }

  html += `</${tag}>`;
  return { html, nextIndex: i };
}

export function markdownToEditableHtml(markdown: string): string {
  const normalized = markdown.replace(/\r\n/g, "\n");
  if (!normalized.trim()) return "";

  const lines = normalized.split("\n");
  const out: string[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Blank lines
    if (!line.trim()) {
      i++;
      continue;
    }

    // HTML comments <!-- ... -->
    if (/^\s*<!--/.test(line)) {
      while (i < lines.length && !lines[i].includes("-->")) {
        i++;
      }
      i++;
      continue;
    }

    // Fenced code block (``` or ~~~)
    const fenceMatch = /^\s*(`{3,}|~{3,})([^\s`~]*)\s*$/.exec(line);
    if (fenceMatch) {
      const fence = fenceMatch[1];
      const lang = fenceMatch[2] || "";
      const closeRe = new RegExp(`^\\s*${fence[0]}{${fence.length},}\\s*$`);
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !closeRe.test(lines[i])) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      out.push(
        `<pre data-lang="${escapeHtml(lang)}"><code>${escapeHtml(codeLines.join("\n"))}</code></pre>`
      );
      continue;
    }

    // HTML block (<div align="center">, <details>, <table>, <img ...>, etc.)
    const htmlOpen = BLOCK_HTML_OPEN_RE.exec(line);
    if (htmlOpen) {
      const tag = htmlOpen[1].toLowerCase();
      if (VOID_OR_SELF_CLOSING_RE.test(line)) {
        out.push(sanitizeHtmlFragment(line.trim()));
        i++;
        continue;
      }

      const closeTagRe = new RegExp(`</${tag}>`, "i");
      const openTagRe = new RegExp(`<${tag}\\b`, "gi");
      const closeCountRe = new RegExp(`</${tag}>`, "gi");
      const blockLines: string[] = [line];
      let depth =
        (line.match(openTagRe)?.length ?? 0) - (line.match(closeCountRe)?.length ?? 0);
      i++;
      while (i < lines.length && (depth > 0 || (!closeTagRe.test(blockLines[blockLines.length - 1]) && lines[i].trim() !== ""))) {
        const curLine = lines[i];
        blockLines.push(curLine);
        depth +=
          (curLine.match(openTagRe)?.length ?? 0) - (curLine.match(closeCountRe)?.length ?? 0);
        i++;
        if (depth <= 0) break;
      }

      const rawHtmlBlock = blockLines.join("\n");
      const sanitized = sanitizeHtmlFragment(rawHtmlBlock);
      if (sanitized.trim()) {
        // Store raw HTML metadata on wrapper containers (<details>, aligned divs, figures)
        // Leave <table> directly editable so cell changes serialize back to Markdown
        if (/^(div|center|details|figure|section|article)$/i.test(tag)) {
          const encoded = encodeURIComponent(rawHtmlBlock);
          out.push(`<div data-raw-html="${encoded}">${sanitized}</div>`);
        } else {
          out.push(sanitized);
        }
      }
      continue;
    }

    // Horizontal rule
    if (/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
      out.push("<hr>");
      i++;
      continue;
    }

    // Setext Heading (Title\n=== or Sub\n---)
    if (
      i + 1 < lines.length &&
      line.trim() &&
      !isBlockStart(line) &&
      /^\s*(?:={2,}|-{2,})\s*$/.test(lines[i + 1])
    ) {
      const level = lines[i + 1].trim().startsWith("=") ? 1 : 2;
      out.push(`<h${level}>${renderInlineMarkdown(line.trim())}</h${level}>`);
      i += 2;
      continue;
    }

    // ATX Headings
    const headingMatch = /^(#{1,6})\s+(.*?)\s*#*$/.exec(line);
    if (headingMatch) {
      const level = headingMatch[1].length;
      out.push(`<h${level}>${renderInlineMarkdown(headingMatch[2])}</h${level}>`);
      i++;
      continue;
    }

    // GFM table
    if (line.includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const headers = splitTableRow(line);
      i += 2;
      const bodyRows: string[][] = [];
      while (i < lines.length && lines[i].trim() && lines[i].includes("|")) {
        bodyRows.push(splitTableRow(lines[i]));
        i++;
      }
      const thead = `<thead><tr>${headers.map((h) => `<th>${renderInlineMarkdown(h)}</th>`).join("")}</tr></thead>`;
      const tbody =
        bodyRows.length > 0
          ? `<tbody>${bodyRows
              .map(
                (r) =>
                  `<tr>${headers
                    .map((_, idx) => `<td>${renderInlineMarkdown(r[idx] ?? "")}</td>`)
                    .join("")}</tr>`
              )
              .join("")}</tbody>`
          : "";
      out.push(`<table>${thead}${tbody}</table>`);
      continue;
    }

    // Blockquote
    if (/^\s*>\s?/.test(line)) {
      const quoteLines: string[] = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
        quoteLines.push(lines[i].replace(/^\s*>\s?/, ""));
        i++;
      }
      out.push(
        `<blockquote>${markdownToEditableHtml(quoteLines.join("\n")) || "<p><br></p>"}</blockquote>`
      );
      continue;
    }

    // Bullet / Task / Ordered List (with nesting support)
    if (/^\s*(?:[-*+]|\d+[.)])\s+/.test(line)) {
      const parsedItems: ListItemParsed[] = [];
      while (i < lines.length && /^\s*(?:[-*+]|\d+[.)])\s+/.test(lines[i])) {
        const cur = lines[i];
        const ulTask = /^(\s*)[-*+]\s+\[([ xX])\]\s*(.*)$/.exec(cur);
        if (ulTask) {
          parsedItems.push({
            indent: Math.floor(ulTask[1].length / 2),
            ordered: false,
            isTask: true,
            checked: ulTask[2].toLowerCase() === "x",
            htmlContent: renderInlineMarkdown(ulTask[3]),
          });
          i++;
          continue;
        }
        const ulPlain = /^(\s*)[-*+]\s+(.*)$/.exec(cur);
        if (ulPlain) {
          parsedItems.push({
            indent: Math.floor(ulPlain[1].length / 2),
            ordered: false,
            isTask: false,
            checked: false,
            htmlContent: renderInlineMarkdown(ulPlain[2]),
          });
          i++;
          continue;
        }
        const olMatch = /^(\s*)\d+[.)]\s+(.*)$/.exec(cur);
        if (olMatch) {
          parsedItems.push({
            indent: Math.floor(olMatch[1].length / 2),
            ordered: true,
            isTask: false,
            checked: false,
            htmlContent: renderInlineMarkdown(olMatch[2]),
          });
          i++;
          continue;
        }
        break;
      }

      let cursor = 0;
      while (cursor < parsedItems.length) {
        const built = buildNestedListHtml(parsedItems, cursor, parsedItems[cursor].indent);
        out.push(built.html);
        cursor = built.nextIndex;
      }
      continue;
    }

    // Indented 4-space code block
    if (/^(?: {4}|\t)/.test(line)) {
      const codeLines: string[] = [];
      while (i < lines.length && (/^(?: {4}|\t)/.test(lines[i]) || lines[i].trim() === "")) {
        if (lines[i].trim() === "" && i + 1 < lines.length && !/^(?: {4}|\t)/.test(lines[i + 1])) {
          break;
        }
        codeLines.push(lines[i].replace(/^(?: {4}|\t)/, ""));
        i++;
      }
      out.push(`<pre><code>${escapeHtml(codeLines.join("\n"))}</code></pre>`);
      continue;
    }

    // Paragraph (collect consecutive plain lines)
    const paraLines: string[] = [];
    while (i < lines.length && lines[i].trim() !== "" && !isBlockStart(lines[i], lines[i + 1])) {
      if (i + 1 < lines.length && /^\s*(?:={2,}|-{2,})\s*$/.test(lines[i + 1])) {
        break;
      }
      paraLines.push(lines[i]);
      i++;
    }
    if (paraLines.length > 0) {
      out.push(`<p>${paraLines.map(renderInlineMarkdown).join("<br>")}</p>`);
    } else {
      out.push(`<p>${renderInlineMarkdown(lines[i] ?? "")}</p>`);
      i++;
    }
  }

  return out.join("");
}

function serializeInline(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) {
    return (node.textContent ?? "").replace(/\u00a0/g, " ");
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return "";
  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();

  if (tag === "br") return "\n";
  if (tag === "input") return "";
  if (tag === "img") {
    const assetId = el.getAttribute("data-note-asset");
    const src = assetId ? `note-img://${assetId}` : el.getAttribute("src") ?? "";
    const alt = el.getAttribute("alt") ?? "";
    const width = el.getAttribute("width");
    const height = el.getAttribute("height");
    if (width || height) {
      const attrs = [`src="${src}"`, `alt="${alt}"`];
      if (width) attrs.push(`width="${width}"`);
      if (height) attrs.push(`height="${height}"`);
      return `<img ${attrs.join(" ")} />`;
    }
    return `![${alt}](${src})`;
  }
  if (tag === "code" && el.parentElement?.tagName.toLowerCase() !== "pre") {
    return `\`${(el.textContent ?? "").replace(/`/g, "\\`")}\``;
  }

  const inner = Array.from(el.childNodes).map(serializeInline).join("");

  switch (tag) {
    case "strong":
    case "b":
      return inner.trim() ? `**${inner}**` : inner;
    case "em":
    case "i":
      return inner.trim() ? `*${inner}*` : inner;
    case "del":
    case "s":
    case "strike":
      return inner.trim() ? `~~${inner}~~` : inner;
    case "u":
    case "kbd":
    case "mark":
    case "sub":
    case "sup":
      return inner.trim() ? `<${tag}>${inner}</${tag}>` : inner;
    case "a": {
      const href = el.getAttribute("href") ?? "";
      return href ? `[${inner}](${href})` : inner;
    }
    case "p":
    case "div":
      return inner ? `${inner} ` : "";
    default:
      return inner;
  }
}

function serializeTable(table: HTMLElement): string {
  const rows = Array.from(table.querySelectorAll("tr"));
  if (rows.length === 0) return "";
  const matrix = rows
    .map((tr) =>
      Array.from(tr.querySelectorAll("th, td")).map((cell) =>
        serializeInline(cell)
          .replace(/\s*\n+\s*/g, " ")
          .replace(/\s{2,}/g, " ")
          .replace(/\|/g, "\\|")
          .trim()
      )
    )
    .filter((r) => r.length > 0);
  if (matrix.length === 0) return "";
  const colCount = Math.max(...matrix.map((r) => r.length), 1);
  const header = [...matrix[0]];
  while (header.length < colCount) header.push("");
  const separator = Array.from({ length: colCount }, () => "---");
  const lines = [
    `| ${header.join(" | ")} |`,
    `| ${separator.join(" | ")} |`,
    ...matrix.slice(1).map((r) => {
      const padded = [...r];
      while (padded.length < colCount) padded.push("");
      return `| ${padded.join(" | ")} |`;
    }),
  ];
  return lines.join("\n");
}

function serializeList(el: HTMLElement, ordered: boolean, depth = 0): string {
  const pad = "  ".repeat(depth);
  let num = 1;
  const lines: string[] = [];

  for (const li of Array.from(el.children)) {
    if (li.tagName.toLowerCase() !== "li") continue;
    const checkbox = li.querySelector(':scope > input[type="checkbox"]') as HTMLInputElement | null;
    const inlineParts: string[] = [];
    const subLists: string[] = [];

    for (const child of Array.from(li.childNodes)) {
      if (child.nodeType === Node.ELEMENT_NODE) {
        const cTag = (child as HTMLElement).tagName.toLowerCase();
        if (cTag === "ul" || cTag === "ol") {
          subLists.push(serializeList(child as HTMLElement, cTag === "ol", depth + 1));
          continue;
        }
      }
      inlineParts.push(serializeInline(child));
    }

    const lineText = inlineParts.join("").trim();
    if (checkbox) {
      lines.push(`${pad}- [${checkbox.checked ? "x" : " "}] ${lineText}`);
    } else if (ordered) {
      lines.push(`${pad}${num++}. ${lineText}`);
    } else {
      lines.push(`${pad}- ${lineText}`);
    }
    if (subLists.length > 0) {
      lines.push(...subLists);
    }
  }
  return lines.join("\n");
}

function serializeBlock(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) {
    return (node.textContent ?? "").replace(/\u00a0/g, " ").trim();
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return "";
  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();

  // Preserve custom HTML blocks (centered divs, details/summary, etc.) unless emptied
  const rawHtmlEncoded = el.getAttribute("data-raw-html");
  if (rawHtmlEncoded) {
    try {
      const decoded = decodeURIComponent(rawHtmlEncoded);
      if (el.innerHTML.trim()) return decoded;
    } catch {
      // fall through to normal serialization
    }
  }

  switch (tag) {
    case "h1":
    case "h2":
    case "h3":
    case "h4":
    case "h5":
    case "h6": {
      const level = Number(tag[1]);
      return `${"#".repeat(level)} ${Array.from(el.childNodes).map(serializeInline).join("").trim()}`;
    }
    case "hr":
      return "---";
    case "img":
      return serializeInline(el);
    case "pre": {
      const lang = el.getAttribute("data-lang") ?? "";
      const codeEl = el.querySelector("code");
      const raw = (codeEl ? codeEl.textContent : el.textContent) ?? "";
      return `\`\`\`${lang}\n${raw.replace(/\n+$/, "")}\n\`\`\``;
    }
    case "blockquote": {
      const innerText = Array.from(el.childNodes)
        .map((child) => serializeBlock(child))
        .filter(Boolean)
        .join("\n\n");
      return innerText
        .split("\n")
        .map((l) => (l ? `> ${l}` : ">"))
        .join("\n");
    }
    case "ul":
      return serializeList(el, false, 0);
    case "ol":
      return serializeList(el, true, 0);
    case "table":
      return serializeTable(el);
    case "p":
    case "div": {
      const hasBlocks = Array.from(el.children).some((c) =>
        /^(p|div|h[1-6]|ul|ol|blockquote|pre|table|hr|img)$/i.test(c.tagName)
      );
      if (hasBlocks) {
        return Array.from(el.childNodes).map(serializeBlock).filter(Boolean).join("\n\n");
      }
      return Array.from(el.childNodes).map(serializeInline).join("").replace(/\n+$/, "");
    }
    default:
      return Array.from(el.childNodes).map(serializeInline).join("");
  }
}

export function editableHtmlToMarkdown(root: HTMLElement): string {
  const blocks: string[] = [];
  for (const child of Array.from(root.childNodes)) {
    const serialized = serializeBlock(child);
    if (serialized.length > 0) {
      blocks.push(serialized);
    }
  }
  return blocks.join("\n\n");
}
