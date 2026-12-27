// A small, safe part of Markdown. The result is plain data that React turns into elements,
// so text in a note can never become HTML or a script.

export type Inline =
  | { type: "text" | "bold" | "italic" | "code"; text: string }
  | { type: "link"; text: string; href: string };
export type Block =
  | { type: "heading"; level: 1 | 2 | 3; content: Inline[] }
  | { type: "paragraph" | "quote"; lines: Inline[][] }
  | { type: "code"; text: string }
  | { type: "rule" }
  | { type: "list"; ordered: boolean; items: Inline[][] }
  /** `line` is where the checkbox stands in the note, so ticking it can change that line. */
  | { type: "checklist"; items: { content: Inline[]; checked: boolean; line: number }[] };

const CHECK = /^\s*[-*]\s+\[([ xX])\]\s?(.*)$/;
const BULLET = /^\s*[-*•]\s+(.*)$/;
const NUMBER = /^\s*[0-9০-৯]+[.)।]\s+(.*)$/;

const INLINE =
  /\*\*(?<bold>[^*\n]+)\*\*|`(?<code>[^`\n]+)`|\[(?<label>[^\]\n]+)\]\((?<href>https?:\/\/[^\s)]+)\)|(?<url>https?:\/\/[^\s<>"')\]]+)|\*(?<italic>[^*\s][^*\n]*)\*/g;

export function parseInline(text: string): Inline[] {
  const parts: Inline[] = [];
  let at = 0;
  for (const match of text.matchAll(INLINE)) {
    if (match.index > at) parts.push({ type: "text", text: text.slice(at, match.index) });
    const { bold, code, label, href, url, italic } = match.groups!;
    if (bold) parts.push({ type: "bold", text: bold });
    else if (code) parts.push({ type: "code", text: code });
    else if (href) parts.push({ type: "link", text: label, href });
    else if (url) parts.push({ type: "link", text: url, href: url });
    else parts.push({ type: "italic", text: italic });
    at = match.index + match[0].length;
  }
  if (at < text.length) parts.push({ type: "text", text: text.slice(at) });
  return parts;
}

export function parseMarkdown(source: string): Block[] {
  const lines = source.split(/\r?\n/);
  const blocks: Block[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const last = blocks.at(-1);
    // A list or a paragraph goes on only when the line before it was not empty.
    const continues = i > 0 && lines[i - 1].trim() !== "";

    if (line.trim() === "") continue;
    if (line.startsWith("```")) {
      const end = lines.findIndex((other, at) => at > i && other.startsWith("```"));
      const stop = end < 0 ? lines.length : end;
      blocks.push({ type: "code", text: lines.slice(i + 1, stop).join("\n") });
      i = stop;
      continue;
    }
    const heading = /^(#{1,3})\s+(.+)$/.exec(line);
    if (heading) {
      blocks.push({ type: "heading", level: heading[1].length as 1 | 2 | 3, content: parseInline(heading[2]) });
      continue;
    }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      blocks.push({ type: "rule" });
      continue;
    }
    const check = CHECK.exec(line);
    if (check) {
      const item = { content: parseInline(check[2]), checked: check[1] !== " ", line: i };
      if (continues && last?.type === "checklist") last.items.push(item);
      else blocks.push({ type: "checklist", items: [item] });
      continue;
    }
    const bullet = BULLET.exec(line);
    const listed = bullet ?? NUMBER.exec(line);
    if (listed) {
      const ordered = !bullet;
      if (continues && last?.type === "list" && last.ordered === ordered) last.items.push(parseInline(listed[1]));
      else blocks.push({ type: "list", ordered, items: [parseInline(listed[1])] });
      continue;
    }
    const type = line.startsWith(">") ? "quote" : "paragraph";
    const content = parseInline(type === "quote" ? line.replace(/^>\s?/, "") : line);
    if (continues && last?.type === type) last.lines.push(content);
    else blocks.push({ type, lines: [content] });
  }
  return blocks;
}

const plain = (parts: Inline[]): Inline[] =>
  parts.map((part) => (part.type === "link" ? { type: "text", text: part.text === part.href ? part.text : `${part.text} (${part.href})` } : part));

/** The same block, with every link as ordinary text and its address in sight. */
export function withoutLinks(block: Block): Block {
  switch (block.type) {
    case "heading":
      return { ...block, content: plain(block.content) };
    case "paragraph":
    case "quote":
      return { ...block, lines: block.lines.map(plain) };
    case "list":
      return { ...block, items: block.items.map(plain) };
    case "checklist":
      return { ...block, items: block.items.map((item) => ({ ...item, content: plain(item.content) })) };
    default:
      return block;
  }
}

export function toggleCheck(source: string, line: number): string {
  const lines = source.split("\n");
  lines[line] = lines[line].replace(/\[([ xX])\]/, (_, mark: string) => (mark === " " ? "[x]" : "[ ]"));
  return lines.join("\n");
}

/** One quiet line for the list of notes. */
export const plainPreview = (source: string, length = 160) =>
  source
    .replace(/^\s*[-*]\s+\[[ xX]\]\s?/gm, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[*`#>]+/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, length);

/** Puts `before` in front of every line that the selection touches, or takes it away again. */
export function togglePrefix(text: string, from: number, to: number, before: string) {
  const start = text.lastIndexOf("\n", from - 1) + 1;
  const end = text.indexOf("\n", to) < 0 ? text.length : text.indexOf("\n", to);
  const lines = text.slice(start, end).split("\n");
  const remove = lines.every((line) => line.startsWith(before));
  const changed = lines.map((line) => (remove ? line.slice(before.length) : before + line)).join("\n");
  return { text: text.slice(0, start) + changed + text.slice(end), cursor: start + changed.length };
}
