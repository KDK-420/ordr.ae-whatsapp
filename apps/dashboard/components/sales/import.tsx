"use client";

import { type ChangeEvent, useMemo, useState } from "react";
import { useT } from "@/lib/i18n";
import { type CustomerRow, type ImportReport, importCustomers, importProducts, type ProductRow } from "@/lib/sales";
import { Dialog, field, ghostBtn, Label, primaryBtn, smallField } from "./ui";

/** What the server takes in one go, and the longest cell it accepts. */
const MAX_ROWS = 5000;
const MAX_CELL = 500;
const MAX_BYTES = 12 * 1024 * 1024;

type Kind = "customers" | "products";
/** One thing a row can say, and the column names a spreadsheet tends to give it (lower case, no spaces or punctuation). */
interface Target {
  key: string;
  label: string;
  aliases: string[];
}
type Targets<K extends string> = Array<Target & { key: K }>;

const CUSTOMER_FIELDS: Targets<keyof CustomerRow> = [
  { key: "company", label: "Company", aliases: ["company", "companyname", "customer", "customername", "client", "clientname", "account", "accountname", "organisation", "organization", "business", "businessname", "firm", "الشركة", "اسمالشركة", "العميل", "اسمالعميل", "name"] },
  { key: "contactName", label: "Contact name", aliases: ["contactname", "contact", "contactperson", "person", "personname", "fullname", "attention", "attn", "representative", "جهةالاتصال", "اسمجهةالاتصال", "الاسم"] },
  { key: "title", label: "Job title", aliases: ["title", "jobtitle", "designation", "position", "role", "المسمىالوظيفي", "الوظيفة"] },
  { key: "phone", label: "Phone", aliases: ["phone", "mobile", "tel", "telephone", "phonenumber", "mobilenumber", "phoneno", "mobileno", "telno", "phone1", "mobile1", "cell", "cellphone", "whatsapp", "contactnumber", "contactno", "الهاتف", "الجوال", "رقمالهاتف", "رقمالجوال"] },
  { key: "phone2", label: "Second phone", aliases: ["phone2", "mobile2", "tel2", "telephone2", "secondphone", "otherphone", "altphone", "alternatephone", "landline", "officephone", "office"] },
  { key: "email", label: "Email", aliases: ["email", "emailaddress", "mail", "emailid", "البريدالإلكتروني", "البريد"] },
  { key: "website", label: "Website", aliases: ["website", "web", "url", "site", "domain", "webaddress", "homepage", "الموقع", "الموقعالإلكتروني"] },
  { key: "trn", label: "Tax number (TRN)", aliases: ["trn", "trnno", "trnnumber", "companytrn", "vat", "vatno", "vatnumber", "vatregistration", "vatregistrationnumber", "taxnumber", "taxno", "taxid", "taxregistrationnumber", "الرقمالضريبي"] },
  { key: "city", label: "City", aliases: ["city", "emirate", "town", "location", "area", "المدينة", "الإمارة"] },
  { key: "address", label: "Address", aliases: ["address", "streetaddress", "officeaddress", "address1", "addressline1", "street", "العنوان"] },
  { key: "industry", label: "Industry", aliases: ["industry", "sector", "businesstype", "segment", "category", "القطاع", "النشاط"] },
  { key: "owner", label: "Assigned to", aliases: ["owner", "salesman", "salesperson", "salesrep", "salesagent", "salesexecutive", "accountmanager", "assignedto", "handledby", "agent", "rep", "المندوب", "المسؤول"] },
  { key: "tags", label: "Tags", aliases: ["tags", "tag", "labels", "label", "group", "الوسوم"] },
  { key: "notes", label: "Notes", aliases: ["notes", "note", "remarks", "remark", "comments", "comment", "description", "ملاحظات"] },
];
const PRODUCT_FIELDS: Targets<keyof ProductRow> = [
  { key: "code", label: "Item code", aliases: ["code", "itemcode", "sku", "productcode", "itemno", "itemnumber", "partno", "partnumber", "reference", "ref", "barcode", "الرمز", "رمزالصنف"] },
  { key: "name", label: "Name", aliases: ["name", "item", "itemname", "product", "productname", "description", "itemdescription", "title", "الاسم", "الصنف", "اسمالصنف", "المنتج"] },
  { key: "unit", label: "Unit", aliases: ["unit", "uom", "units", "unitofmeasure", "measure", "الوحدة"] },
  { key: "price", label: "Price", aliases: ["price", "rate", "unitprice", "sellingprice", "listprice", "saleprice", "sellprice", "unitrate", "amount", "السعر"] },
  { key: "minPrice", label: "Lowest price", aliases: ["minprice", "minimumprice", "minrate", "minimumrate", "minsellingprice", "lowestprice", "floorprice", "bottomprice", "min", "أقلسعر", "الحدالأدنىللسعر"] },
  { key: "category", label: "Category", aliases: ["category", "group", "productgroup", "itemgroup", "family", "department", "type", "الفئة", "التصنيف"] },
];

const SAMPLE: Record<Kind, { name: string; text: string }> = {
  customers: {
    name: "customers-sample.csv",
    text: 'Company,Contact name,Job title,Phone,Phone 2,Email,Website,TRN,City,Address,Industry,Owner,Tags,Notes\r\nAl Noor Trading LLC,Ahmed Khan,Purchase Manager,+971501234567,+97143334455,ahmed@alnoor.example,alnoor.example,100123456700003,Dubai,"Office 12, Al Quoz 3",Building materials,,"contractor, vip",Met at the exhibition\r\n',
  },
  products: { name: "products-sample.csv", text: "Item code,Name,Unit,Price,Min price,Category\r\nCEM-50,Cement 50 kg bag,bag,18.50,17.00,Cement\r\n" },
};

/** A column name as it is compared: lower case, letters and digits only, so "Company Name" and "company_name" are the same. */
const plain = (s: string): string => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

/** Which of comma, semicolon or tab separates the cells: the one the first line uses most, outside quotes. */
function delimiterOf(text: string): string {
  let commas = 0;
  let semicolons = 0;
  let tabs = 0;
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') quoted = !quoted;
    else if (quoted) continue;
    else if (ch === "\n" || ch === "\r") break;
    else if (ch === ",") commas++;
    else if (ch === ";") semicolons++;
    else if (ch === "\t") tabs++;
  }
  if (semicolons > commas && semicolons >= tabs) return ";";
  return tabs > commas ? "\t" : ",";
}

/**
 * Reads CSV text into rows of cells. Cells in quotes may hold the separator, line breaks and
 * doubled quotes; lines end in LF, CRLF or CR; a byte order mark at the start is dropped. The
 * separator is a comma or a semicolon (as Excel writes in many countries), or a tab when rows
 * are pasted straight from a spreadsheet.
 */
export function parseCsv(input: string): string[][] {
  const text = input.replace(/^\uFEFF/, "");
  const delimiter = delimiterOf(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (quoted) {
      if (ch !== '"') cell += ch;
      else if (text[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = false;
    } else if (ch === '"' && cell.trim() === "") {
      // A quote only opens a cell at its start: 5" pipe stays as it is written.
      quoted = true;
      cell = "";
    } else if (ch === delimiter) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

/** A file's bytes as text: UTF-8, UTF-16 as Excel's "Unicode text" writes it, or Western Windows text when it is neither. */
function decode(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

/**
 * Matches the file's columns to what a row can say, by name: first the names that are exactly
 * a known one, then the ones that end or start with a known one ("Contact email", "Customer
 * name (English)"). A column is used once. The person corrects the rest by hand.
 */
function guess(fields: Target[], headers: string[]): Record<string, number> {
  const names = headers.map(plain);
  const used = new Set<number>();
  const map: Record<string, number> = {};
  const pass = (fits: (name: string, alias: string) => boolean) => {
    for (const f of fields) {
      if (map[f.key] !== undefined) continue;
      for (const alias of f.aliases) {
        const at = names.findIndex((name, i) => name !== "" && !used.has(i) && fits(name, alias));
        if (at < 0) continue;
        map[f.key] = at;
        used.add(at);
        break;
      }
    }
  };
  pass((name, alias) => name === alias);
  // Short words ("name", "rate", "city") are inside too many others to be trusted as a part.
  pass((name, alias) => alias.length >= 5 && name.endsWith(alias));
  pass((name, alias) => alias.length >= 5 && name.startsWith(alias));
  return map;
}

interface Sheet {
  headers: string[];
  /** The rows under the heading, each with its row number in the file (the heading is row 1). */
  records: Array<{ line: number; cells: string[] }>;
}

/**
 * Brings a spreadsheet in: choose or paste it, say which column is what, check what would
 * happen, then import. Nothing is saved before the last step.
 */
export function ImportDialog({ kind, onClose, onDone }: { kind: Kind; onClose: () => void; onDone: () => void }) {
  const t = useT();
  const fields: Target[] = kind === "customers" ? CUSTOMER_FIELDS : PRODUCT_FIELDS;
  const [pasted, setPasted] = useState("");
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [map, setMap] = useState<Record<string, number>>({});
  const [checked, setChecked] = useState<ImportReport | null>(null);
  const [result, setResult] = useState<ImportReport | null>(null);
  const [busy, setBusy] = useState<"check" | "import" | null>(null);
  const [error, setError] = useState<string | null>(null);

  /** What is sent: one object per row, every cell as text, empty cells left out. */
  const rows = useMemo(
    () =>
      (sheet?.records ?? []).map((r) => {
        const out: Record<string, string> = {};
        for (const f of fields) {
          const at = map[f.key];
          const value = at === undefined ? "" : (r.cells[at] ?? "").slice(0, MAX_CELL).trim();
          if (value) out[f.key] = value;
        }
        return out;
      }),
    [sheet, map, fields],
  );

  function open(text: string) {
    const records = parseCsv(text)
      .map((cells, i) => ({ line: i + 1, cells: cells.map((c) => c.trim()) }))
      .filter((r) => r.cells.some(Boolean));
    const head = records[0];
    if (!head || records.length < 2) return setError(t("There is nothing to import here. The first row must hold the column names, with at least one row under it."));
    setSheet({ headers: head.cells, records: records.slice(1) });
    setMap(guess(fields, head.cells));
    setChecked(null);
    setResult(null);
    setError(null);
  }

  async function choose(ev: ChangeEvent<HTMLInputElement>) {
    const file = ev.target.files?.[0];
    if (!file) return;
    if (file.size > MAX_BYTES) return setError(t("This file is too big to read here. Split it into files of up to 5,000 rows."));
    try {
      open(decode(new Uint8Array(await file.arrayBuffer())));
    } catch {
      setError(t("Could not read this file. Save it as CSV and try again."));
    }
  }

  function startOver() {
    setSheet(null);
    setMap({});
    setChecked(null);
    setResult(null);
    setError(null);
  }

  async function send(dryRun: boolean) {
    setBusy(dryRun ? "check" : "import");
    setError(null);
    try {
      const report = kind === "customers" ? await importCustomers(rows as CustomerRow[], dryRun) : await importProducts(rows as ProductRow[], dryRun);
      if (dryRun) setChecked(report);
      else {
        setResult(report);
        onDone();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t(dryRun ? "Could not check the file" : "Could not import the file"));
    } finally {
      setBusy(null);
    }
  }

  const sample = SAMPLE[kind];
  const count = sheet?.records.length ?? 0;
  const tooMany = count > MAX_ROWS;
  const mapped = fields.filter((f) => map[f.key] !== undefined);
  const has = (key: string) => map[key] !== undefined;
  const enough = kind === "customers" ? has("company") || has("contactName") : has("name") && has("price");
  const columnName = (i: number): string => sheet?.headers[i] || t("Column {n}", { n: i + 1 });
  /** The server counts from the rows it was sent; the person looks at the rows of their file. */
  const lineOf = (row: number): number => sheet?.records[row - 2]?.line ?? row;

  const problem = error ? (
    <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
      {error}
    </p>
  ) : null;

  const outcome = (report: ImportReport) => (
    <div className="space-y-3">
      <dl className="grid grid-cols-3 gap-2 text-center">
        {(
          [
            [t("New"), report.created, "text-emerald-700"],
            [t("Updated"), report.updated, "text-slate-900"],
            [t("Skipped"), report.skipped.length, report.skipped.length > 0 ? "text-amber-700" : "text-slate-900"],
          ] as const
        ).map(([label, n, tone]) => (
          <div key={label} className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
            <dt className="text-xs font-medium text-slate-600">{label}</dt>
            <dd className={`text-xl font-bold ${tone}`}>{n.toLocaleString("en-US")}</dd>
          </div>
        ))}
      </dl>
      {report.skipped.length > 0 && (
        <div>
          <h3 className="mb-1 text-sm font-medium text-slate-700">{t(report.dryRun ? "Rows that will be skipped" : "Rows that were skipped")}</h3>
          <ul className="max-h-48 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200 text-sm">
            {report.skipped.map((s) => (
              <li key={s.row} className="flex gap-3 px-3 py-1.5">
                <span className="w-20 shrink-0 font-medium text-slate-900">{t("Row {n}", { n: lineOf(s.row) })}</span>
                <span className="min-w-0 break-words text-slate-600" dir="auto">{s.reason}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );

  return (
    <Dialog wide title={t(kind === "customers" ? "Import customers" : "Import products")} onClose={onClose}>
      {result ? (
        <div className="space-y-4">
          <p role="status" className="text-sm font-medium text-slate-900">{t("The import is done.")}</p>
          {outcome(result)}
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className={ghostBtn} onClick={startOver}>{t("Import another file")}</button>
            <button type="button" className={primaryBtn} onClick={onClose}>{t("Done")}</button>
          </div>
        </div>
      ) : !sheet ? (
        <div className="space-y-4">
          <p className="text-sm text-slate-600">
            {t(kind === "customers" ? "Bring in your customer list from a spreadsheet: save it as CSV and choose the file. A customer who is already in the book is not added twice." : "Bring in your price list from a spreadsheet: save it as CSV and choose the file. A product that is already on the list gets its new price.")}
          </p>
          <Label text={t("CSV file")} hint={t("Up to 5,000 rows at a time. The first row must hold the column names.")}>
            <input type="file" accept=".csv,text/csv,text/plain" onChange={(ev) => void choose(ev)} className="block w-full text-sm text-slate-700 file:me-3 file:rounded-md file:border file:border-slate-300 file:bg-white file:px-2.5 file:py-1 file:text-xs file:font-medium file:text-slate-700" />
          </Label>
          <Label text={t("Or paste the rows here")}>
            <textarea value={pasted} onChange={(ev) => setPasted(ev.target.value)} rows={5} spellCheck={false} dir="auto" className={`${field} font-mono text-xs`} />
          </Label>
          {problem}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <a href={`data:text/csv;charset=utf-8,${encodeURIComponent(`\uFEFF${sample.text}`)}`} download={sample.name} className="text-sm font-medium text-brand hover:underline">
              {t("Download a sample file")}
            </a>
            <div className="flex gap-2">
              <button type="button" className={ghostBtn} onClick={onClose}>{t("Cancel")}</button>
              <button type="button" className={primaryBtn} disabled={!pasted.trim()} onClick={() => open(pasted)}>{t("Continue")}</button>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-slate-600">{t("{n} rows found. Say which column of your file holds what.", { n: count.toLocaleString("en-US") })}</p>
          {tooMany && (
            <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
              {t("This file has {n} rows. Up to 5,000 can be imported at a time, so split it into smaller files.", { n: count.toLocaleString("en-US") })}
            </p>
          )}
          <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3">
            {fields.map((f) => (
              <Label key={f.key} text={t(f.label)}>
                <select
                  className={smallField}
                  value={map[f.key] ?? ""}
                  disabled={busy !== null}
                  onChange={(ev) => {
                    const next = { ...map };
                    if (ev.target.value === "") delete next[f.key];
                    else next[f.key] = Number(ev.target.value);
                    setMap(next);
                    // What was checked is no longer what would be sent.
                    setChecked(null);
                  }}
                >
                  <option value="">{t("Not in this file")}</option>
                  {sheet.headers.map((_, i) => (
                    <option key={i} value={i}>{columnName(i)}</option>
                  ))}
                </select>
              </Label>
            ))}
          </div>
          {!enough && <p className="text-sm text-amber-700">{t(kind === "customers" ? "Choose the column with the company or the contact name to go on." : "Choose the columns with the name and the price to go on.")}</p>}

          {mapped.length > 0 && (
            <div>
              <h3 className="mb-1 text-sm font-medium text-slate-700">{t("The first rows, as they will be read")}</h3>
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="min-w-full text-xs">
                  <thead className="bg-slate-50 text-slate-600">
                    <tr>
                      <th scope="col" className="px-2 py-1.5 text-start font-medium">{t("Row")}</th>
                      {mapped.map((f) => (
                        <th key={f.key} scope="col" className="whitespace-nowrap px-2 py-1.5 text-start font-medium">{t(f.label)}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {sheet.records.slice(0, 5).map((r, i) => (
                      <tr key={r.line}>
                        <td className="px-2 py-1.5 text-slate-500">{r.line}</td>
                        {mapped.map((f) => (
                          <td key={f.key} className="max-w-48 truncate px-2 py-1.5 text-start text-slate-900">
                            <bdi>{rows[i]?.[f.key] ?? ""}</bdi>
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {checked && (
            <div className="space-y-2 border-t border-slate-200 pt-4">
              <p role="status" className="text-sm font-medium text-slate-900">{t("Nothing is saved yet. This is what the import will do:")}</p>
              {outcome(checked)}
            </div>
          )}
          {problem}
          <div className="flex flex-wrap justify-between gap-2">
            <button type="button" className={ghostBtn} disabled={busy !== null} onClick={startOver}>{t("Choose another file")}</button>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={checked ? ghostBtn : primaryBtn} disabled={busy !== null || tooMany || !enough} onClick={() => void send(true)}>
                {t(busy === "check" ? "Checking…" : checked ? "Check again" : "Check")}
              </button>
              {checked && (
                <button type="button" className={primaryBtn} disabled={busy !== null || tooMany || !enough || checked.created + checked.updated === 0} onClick={() => void send(false)}>
                  {busy === "import" ? t("Importing…") : t("Import {n} rows", { n: count.toLocaleString("en-US") })}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </Dialog>
  );
}
