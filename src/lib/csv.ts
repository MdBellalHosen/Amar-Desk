type Cell = string | number | null;

/** A cell that starts with = + - or @ would run as a formula in Excel, so it gets a quote in front. */
function cell(value: Cell): string {
  if (typeof value === "number") return String(value);
  let text = value ?? "";
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** The mark at the start tells Excel the file is UTF-8, so Bangla text shows correctly. */
export const toCsv = (rows: Cell[][]) => `\uFEFF${rows.map((row) => row.map(cell).join(",")).join("\r\n")}\r\n`;
