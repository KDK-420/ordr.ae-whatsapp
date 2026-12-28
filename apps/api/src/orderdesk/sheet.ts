import { inflateRawSync } from "node:zlib";

/**
 * Reads a spreadsheet into rows of text cells: an Excel workbook (.xlsx) or a CSV file. A workbook
 * is a zip of XML files; this reads the first sheet that has anything in it, with the limits a
 * file from outside needs (size after unpacking, rows, columns, cell length).
 */

export class SheetError extends Error {}

export interface Sheet {
  name: string;
  /** Every row has the same number of cells; empty rows are dropped. */
  rows: string[][];
  /** True when rows were left out because the sheet is longer than the limit. */
  truncated: boolean;
}

export const SHEET_LIMITS = { bytes: 5 * 1024 * 1024, unpackedBytes: 60 * 1024 * 1024, rows: 20_000, columns: 40, cell: 500 };

const clean = (s: string): string => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").replace(/\s+/g, " ").trim().slice(0, SHEET_LIMITS.cell);

/** Equal-width rows, without the empty ones and without empty columns on the right. */
function tidy(name: string, raw: string[][], truncated: boolean): Sheet {
  const rows = raw.map((r) => r.map((c) => clean(c ?? ""))).filter((r) => r.some((c) => c));
  const width = Math.min(SHEET_LIMITS.columns, Math.max(0, ...rows.map((r) => r.reduce((last, c, i) => (c ? i + 1 : last), 0))));
  return { name, rows: rows.map((r) => Array.from({ length: width }, (_, i) => r[i] ?? "")), truncated };
}

// ---- CSV ----

function delimiterOf(text: string): string {
  const counts: Record<string, number> = { ",": 0, ";": 0, "\t": 0 };
  let quoted = false;
  for (const ch of text) {
    if (ch === '"') quoted = !quoted;
    else if (quoted) continue;
    else if (ch === "\n" || ch === "\r") break;
    else if (ch in counts) counts[ch]!++;
  }
  if (counts[";"]! > counts[","]! && counts[";"]! >= counts["\t"]!) return ";";
  return counts["\t"]! > counts[","]! ? "\t" : ",";
}

/** CSV text as rows. Cells in quotes may hold the separator, line breaks and doubled quotes. */
export function parseCsv(text: string): Sheet {
  const src = text.replace(/^\ufeff/, "");
  const sep = delimiterOf(src);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  let truncated = false;
  const endRow = () => {
    row.push(cell);
    cell = "";
    rows.push(row);
    row = [];
  };
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!;
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && cell === "") quoted = true;
    else if (ch === sep) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      endRow();
      if (rows.length >= SHEET_LIMITS.rows) {
        truncated = i < src.length - 1;
        break;
      }
    } else cell += ch;
  }
  if (!truncated && (cell !== "" || row.length)) endRow();
  return tidy("CSV", rows, truncated);
}

// ---- Excel ----

interface ZipEntry {
  name: string;
  method: number;
  packedSize: number;
  size: number;
  offset: number;
}

/** The files in a zip, from the directory at its end. */
function zipEntries(buf: Buffer): ZipEntry[] {
  let end = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 65_535); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      end = i;
      break;
    }
  }
  if (end < 0) throw new SheetError("This is not an Excel workbook. Save it as .xlsx or CSV and try again.");
  const count = buf.readUInt16LE(end + 10);
  let at = buf.readUInt32LE(end + 16);
  const entries: ZipEntry[] = [];
  for (let n = 0; n < count && at + 46 <= buf.length; n++) {
    if (buf.readUInt32LE(at) !== 0x02014b50) break;
    const nameLength = buf.readUInt16LE(at + 28);
    entries.push({
      name: buf.toString("utf8", at + 46, at + 46 + nameLength),
      method: buf.readUInt16LE(at + 10),
      packedSize: buf.readUInt32LE(at + 20),
      size: buf.readUInt32LE(at + 24),
      offset: buf.readUInt32LE(at + 42),
    });
    at += 46 + nameLength + buf.readUInt16LE(at + 30) + buf.readUInt16LE(at + 32);
  }
  return entries;
}

function unzip(buf: Buffer, entry: ZipEntry, budget: { left: number }): string {
  if (entry.size > budget.left) throw new SheetError("This workbook is too large. Keep only the sheet you need and try again.");
  const at = entry.offset;
  if (at + 30 > buf.length || buf.readUInt32LE(at) !== 0x04034b50) throw new SheetError("This workbook is damaged. Save it again as .xlsx and try again.");
  const start = at + 30 + buf.readUInt16LE(at + 26) + buf.readUInt16LE(at + 28);
  const packed = buf.subarray(start, start + entry.packedSize);
  let out: Buffer;
  if (entry.method === 0) out = packed;
  else if (entry.method === 8) {
    try {
      out = inflateRawSync(packed, { maxOutputLength: Math.max(1, budget.left) });
    } catch {
      throw new SheetError("This workbook is too large or damaged. Keep only the sheet you need, save it as .xlsx and try again.");
    }
  } else throw new SheetError("This workbook is packed in a way that cannot be read. Save it again as .xlsx and try again.");
  budget.left -= out.length;
  return out.toString("utf8");
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const unescape = (s: string): string =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, ref: string) => {
    if (ref[0] !== "#") return ENTITIES[ref.toLowerCase()] ?? whole;
    const code = ref[1]!.toLowerCase() === "x" ? parseInt(ref.slice(2), 16) : parseInt(ref.slice(1), 10);
    return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
  });
const attr = (tag: string, name: string): string | undefined => new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(tag)?.[1];
/** The text inside a string item: every <t>, without the phonetic hints Excel keeps for some languages. */
const textOf = (xml: string): string => [...xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, "").matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((m) => unescape(m[1]!)).join("");

const columnIndex = (ref: string): number => {
  let n = 0;
  for (const ch of ref) {
    const code = ch.charCodeAt(0);
    if (code < 65 || code > 90) break;
    n = n * 26 + (code - 64);
  }
  return n - 1;
};

/** A number as a person would type it: no binary tail (0.30000000000000004) and no exponent for ordinary sizes. */
function numberText(v: string): string {
  const n = Number(v);
  if (!Number.isFinite(n)) return v;
  return String(Number(n.toPrecision(12)));
}

function readSheetXml(xml: string, shared: string[]): { rows: string[][]; truncated: boolean } {
  const rows: string[][] = [];
  let truncated = false;
  let auto = 0;
  for (const rowMatch of xml.matchAll(/<row\b([^>]*)>([\s\S]*?)<\/row>/g)) {
    const index = Number(attr(rowMatch[1]!, "r")) - 1;
    const at = Number.isInteger(index) && index >= 0 ? index : auto;
    auto = at + 1;
    if (at >= SHEET_LIMITS.rows) {
      truncated = true;
      break;
    }
    const cells: string[] = [];
    let next = 0;
    for (const c of rowMatch[2]!.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = attr(c[1]!, "r");
      const col = ref ? columnIndex(ref) : next;
      next = col + 1;
      if (col < 0 || col >= SHEET_LIMITS.columns) continue;
      const type = attr(c[1]!, "t");
      const body = c[2] ?? "";
      const v = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(body)?.[1];
      let text = "";
      if (type === "s") text = v === undefined ? "" : (shared[Number(v)] ?? "");
      else if (type === "inlineStr") text = textOf(body);
      else if (type === "b") text = v === "1" ? "TRUE" : v === "0" ? "FALSE" : "";
      else if (type === "str" || type === "e") text = v === undefined ? "" : unescape(v);
      else text = v === undefined ? "" : numberText(unescape(v));
      cells[col] = text;
    }
    rows[at] = Array.from(cells, (c) => c ?? "");
  }
  return { rows: Array.from(rows, (r) => r ?? []), truncated };
}

/** The first sheet of an Excel workbook that has anything in it. */
export function parseXlsx(buf: Buffer): Sheet {
  const entries = zipEntries(buf);
  const byName = new Map(entries.map((e) => [e.name.replace(/^\//, ""), e]));
  const budget = { left: SHEET_LIMITS.unpackedBytes };
  const read = (name: string): string | null => {
    const entry = byName.get(name);
    return entry ? unzip(buf, entry, budget) : null;
  };
  const workbook = read("xl/workbook.xml");
  if (workbook === null) throw new SheetError("This is not an Excel workbook. Save it as .xlsx or CSV and try again.");
  const rels = read("xl/_rels/workbook.xml.rels") ?? "";
  const target = new Map<string, string>();
  for (const m of rels.matchAll(/<Relationship\b([^>]*)\/?>/g)) {
    const id = attr(m[1]!, "Id");
    const to = attr(m[1]!, "Target");
    if (id && to) target.set(id, to.startsWith("/") ? to.slice(1) : `xl/${to}`.replace(/\/\.\//g, "/"));
  }
  const sheets = [...workbook.matchAll(/<sheet\b([^>]*)\/?>/g)].map((m, i) => ({
    name: unescape(attr(m[1]!, "name") ?? `Sheet ${i + 1}`),
    path: target.get(attr(m[1]!, "r:id") ?? "") ?? `xl/worksheets/sheet${i + 1}.xml`,
    hidden: !!attr(m[1]!, "state") && attr(m[1]!, "state") !== "visible",
  }));
  const sharedXml = read("xl/sharedStrings.xml") ?? "";
  const shared = [...sharedXml.matchAll(/<si\b[^>]*?(?:\/>|>([\s\S]*?)<\/si>)/g)].map((m) => textOf(m[1] ?? ""));
  let empty: Sheet | null = null;
  for (const sheet of [...sheets.filter((s) => !s.hidden), ...sheets.filter((s) => s.hidden)]) {
    const xml = read(sheet.path);
    if (xml === null) continue;
    const { rows, truncated } = readSheetXml(xml, shared);
    const tidied = tidy(sheet.name, rows, truncated);
    if (tidied.rows.length) return tidied;
    empty ??= tidied;
  }
  if (empty) return empty;
  throw new SheetError("This workbook has no sheet that can be read. Save it again as .xlsx and try again.");
}

/** Reads an uploaded spreadsheet by what it is: a zip is a workbook, anything else is read as CSV text. */
export function readSheet(filename: string, bytes: Buffer): Sheet {
  if (bytes.length > SHEET_LIMITS.bytes) throw new SheetError("This file is too large. The limit is 5 MB.");
  if (bytes.length >= 4 && bytes.readUInt32LE(0) === 0x04034b50) return parseXlsx(bytes);
  if (bytes.length >= 8 && bytes.readUInt32BE(0) === 0xd0cf11e0) throw new SheetError("This is an old Excel file (.xls). Open it in Excel, save it as .xlsx or CSV, and try again.");
  if (/\.xlsx?$/i.test(filename) && bytes.includes(0)) throw new SheetError("This file could not be read. Save it as .xlsx or CSV and try again.");
  // Excel on Windows saves "Unicode text" as UTF-16; everything else is read as UTF-8.
  const text = bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe ? bytes.subarray(2).toString("utf16le") : bytes.toString("utf8");
  return parseCsv(text);
}
