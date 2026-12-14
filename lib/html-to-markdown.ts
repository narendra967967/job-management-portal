// Formatted text from the clipboard (a job post, a Word file) as the plain
// Markdown our editor uses: headings, lists, bold and italic survive a paste;
// everything else becomes text. Browser only. DOMParser never runs scripts or
// loads anything, and the result is plain text, so nothing unsafe gets through.

const SKIP = new Set(["SCRIPT", "STYLE", "TEMPLATE", "NOSCRIPT", "HEAD", "TITLE", "META", "IMG", "SVG", "BUTTON"]);
const BLOCK = new Set(["P", "DIV", "SECTION", "ARTICLE", "HEADER", "FOOTER", "MAIN", "UL", "OL", "TABLE", "TR", "BLOCKQUOTE", "PRE"]);

/** Puts marks around text but keeps the spaces at its ends outside them. */
function wrap(text: string, mark: string): string {
  const m = /^(\s*)([^]*?)(\s*)$/.exec(text)!;
  return m[2] && !m[2].includes("\n") ? `${m[1]}${mark}${m[2]}${mark}${m[3]}` : text;
}

function walk(node: Node, depth: number): string {
  if (node.nodeType === Node.TEXT_NODE) return (node.textContent ?? "").replace(/\s+/g, " ");
  if (!(node instanceof Element) || SKIP.has(node.tagName.toUpperCase())) return "";
  const tag = node.tagName.toUpperCase();
  const isList = tag === "UL" || tag === "OL";
  const inner = () => [...node.childNodes].map((n) => walk(n, depth)).join("");

  if (tag === "BR") return "\n";
  if (/^H[1-6]$/.test(tag)) return `\n\n## ${inner().replace(/\*\*/g, "").replace(/\s+/g, " ").trim()}\n\n`;
  if (isList) {
    let n = 0;
    const items = [...node.children].map((li) => {
      if (li.tagName.toUpperCase() !== "LI") return walk(li, depth + 1);
      n += 1;
      const text = [...li.childNodes].map((c) => walk(c, depth + 1)).join("").replace(/\n{2,}/g, "\n").trim();
      return text ? `\n${"  ".repeat(depth)}${tag === "OL" ? `${n}.` : "-"} ${text}` : "";
    });
    return `${depth ? "" : "\n"}${items.join("")}${depth ? "" : "\n\n"}`;
  }
  // Google Docs wraps everything it copies in a <b> that isn't bold.
  const weight = (node as HTMLElement).style?.fontWeight ?? "";
  if (tag === "STRONG" || tag === "B") return weight === "normal" || weight === "400" ? inner() : wrap(inner(), "**");
  if (tag === "EM" || tag === "I") return wrap(inner(), "*");
  if (tag === "TD" || tag === "TH") return `${inner().trim()} `;
  if (BLOCK.has(tag)) return `\n\n${inner()}\n\n`;
  return inner();
}

/** Markdown for pasted HTML, or null when there's no formatting worth keeping. */
export function htmlToMarkdown(html: string): string | null {
  const doc = new DOMParser().parseFromString(html, "text/html");
  if (!doc.body.querySelector("h1,h2,h3,h4,h5,h6,ul,ol,strong,b,em,i")) return null;
  const text = walk(doc.body, 0)
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n +(?![-\d ])/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return text || null;
}
