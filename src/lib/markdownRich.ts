function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function escapeAttr(url: string): string {
  const trimmed = url.trim();
  if (/^(https?:\/\/|mailto:|\/|#)/i.test(trimmed)) {
    return escapeHtml(trimmed);
  }
  return "#";
}

function renderInlineMarkdown(text: string): string {
  const codeTokens: string[] = [];
  let tokenized = text.replace(/`([^`]+)`/g, (_, code: string) => {
    const idx = codeTokens.length;
    codeTokens.push(`<code>${escapeHtml(code)}</code>`);
    return `\u0000CODE${idx}\u0000`;
  });

  // Escape raw HTML in plain segments first
  tokenized = escapeHtml(tokenized);

  // Links [label](url)
  tokenized = tokenized.replace(
    /\[([^\]]+)\]\(([^)\s]+(?:\s+"[^"]*")?)\)/g,
    (_, label: string, hrefRaw: string) => {
      const href = hrefRaw.replace(/\s+"[^"]*"$/, "");
      return `<a href="${escapeAttr(href)}" target="_blank" rel="noreferrer noopener">${label}</a>`;
    }
  );

  // Bold + italic ***...***
  tokenized = tokenized.replace(/\*\*\*([^\n*]+?)\*\*\*/g, "<strong><em>$1</em></strong>");
  // Bold **...** or __...__
  tokenized = tokenized.replace(/\*\*([^\n*]+?)\*\*/g, "<strong>$1</strong>");
  tokenized = tokenized.replace(/__([^\n_]+?)__/g, "<strong>$1</strong>");
  // Strikethrough ~~...~~
  tokenized = tokenized.replace(/~~([^\n~]+?)~~/g, "<del>$1</del>");
  // Italic *...* or _..._
  tokenized = tokenized.replace(/(^|[^\w*])\*([^\n*]+?)\*(?!\*)/g, "$1<em>$2</em>");
  tokenized = tokenized.replace(/(^|[^\w_])_([^\n_]+?)_(?!_)/g, "$1<em>$2</em>");

  return tokenized.replace(/\u0000CODE(\d+)\u0000/g, (_, idxStr: string) => {
    return codeTokens[Number(idxStr)] ?? "";
  });
}

function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  return trimmed.split("|").map((cell) => cell.trim());
}

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes("|")) return false;
  const cells = splitTableRow(trimmed);
  return cells.length > 0 && cells.every((c) => /^:?-{3,}:?$/.test(c));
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

    // Fenced code block
    const fenceMatch = /^```([^\s`]*)\s*$/.exec(line);
    if (fenceMatch) {
      const lang = fenceMatch[1] || "";
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !/^```\s*$/.test(lines[i])) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      out.push(
        `<pre data-lang="${escapeHtml(lang)}"><code>${escapeHtml(codeLines.join("\n"))}</code></pre>`
      );
      continue;
    }

    // Horizontal rule
    if (/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
      out.push("<hr>");
      i++;
      continue;
    }

    // Headings
    const headingMatch = /^(#{1,6})\s+(.*)$/.exec(line);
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
    if (/^>\s?/.test(line)) {
      const quoteLines: string[] = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) {
        quoteLines.push(lines[i].replace(/^>\s?/, ""));
        i++;
      }
      out.push(`<blockquote><p>${quoteLines.map(renderInlineMarkdown).join("<br>")}</p></blockquote>`);
      continue;
    }

    // Task list / Unordered list
    if (/^[-*+]\s+/.test(line)) {
      const isTask = /^[-*+]\s+\[[ xX]\]\s*/.test(line);
      const items: string[] = [];
      while (i < lines.length && /^[-*+]\s+/.test(lines[i])) {
        const taskMatch = /^[-*+]\s+\[([ xX])\]\s*(.*)$/.exec(lines[i]);
        if (taskMatch) {
          const checked = taskMatch[1].toLowerCase() === "x";
          items.push(
            `<li data-task="true"><input type="checkbox"${checked ? " checked" : ""} /> <span>${renderInlineMarkdown(taskMatch[2])}</span></li>`
          );
        } else {
          const itemText = lines[i].replace(/^[-*+]\s+/, "");
          items.push(`<li>${renderInlineMarkdown(itemText)}</li>`);
        }
        i++;
      }
      out.push(
        `<ul${isTask ? ' class="contains-task-list"' : ""}>${items.join("")}</ul>`
      );
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i])) {
        items.push(`<li>${renderInlineMarkdown(lines[i].replace(/^\d+\.\s+/, ""))}</li>`);
        i++;
      }
      out.push(`<ol>${items.join("")}</ol>`);
      continue;
    }

    // Paragraph (collect consecutive plain lines)
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !/^(#{1,6}\s|```|>\s?|[-*+]\s|\d+\.\s|\s*(?:-{3,}|\*{3,}|_{3,})\s*$)/.test(lines[i]) &&
      !(lines[i].includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1]))
    ) {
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
    case "a": {
      const href = el.getAttribute("href") ?? "";
      return href ? `[${inner}](${href})` : inner;
    }
    default:
      return inner;
  }
}

function serializeTable(table: HTMLElement): string {
  const rows = Array.from(table.querySelectorAll("tr"));
  if (rows.length === 0) return "";
  const matrix = rows.map((tr) =>
    Array.from(tr.querySelectorAll("th, td")).map((cell) =>
      serializeInline(cell).replace(/\n+/g, " ").replace(/\|/g, "\\|").trim()
    )
  );
  const colCount = Math.max(...matrix.map((r) => r.length), 1);
  const header = matrix[0];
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

function serializeBlock(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) {
    return (node.textContent ?? "").replace(/\u00a0/g, " ").trim();
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return "";
  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();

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
        .join("\n");
      return innerText
        .split("\n")
        .map((l) => `> ${l}`)
        .join("\n");
    }
    case "ul": {
      return Array.from(el.children)
        .filter((li) => li.tagName.toLowerCase() === "li")
        .map((li) => {
          const checkbox = li.querySelector('input[type="checkbox"]') as HTMLInputElement | null;
          const text = Array.from(li.childNodes).map(serializeInline).join("").trim();
          if (checkbox) {
            return `- [${checkbox.checked ? "x" : " "}] ${text}`;
          }
          return `- ${text}`;
        })
        .join("\n");
    }
    case "ol": {
      return Array.from(el.children)
        .filter((li) => li.tagName.toLowerCase() === "li")
        .map((li, idx) => {
          const text = Array.from(li.childNodes).map(serializeInline).join("").trim();
          return `${idx + 1}. ${text}`;
        })
        .join("\n");
    }
    case "table":
      return serializeTable(el);
    case "p":
    case "div": {
      // Check if a div wraps block elements (some browsers insert <div> on Enter)
      const hasBlocks = Array.from(el.children).some((c) =>
        /^(p|div|h[1-6]|ul|ol|blockquote|pre|table|hr)$/i.test(c.tagName)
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
