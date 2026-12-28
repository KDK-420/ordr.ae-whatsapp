import { describe, expect, it } from "vitest";
import { workbook, zip } from "../../test/helpers/xlsx";
import { AnthropicOrderReader, BasicOrderReader, chooseByScore, parseLine, parseOrderSheet, parseOrderText, readByRules, UnreadableOrder } from "./reader";
import { SAMPLE_PRODUCTS } from "./sample";
import { ProductIndex, type SearchProduct } from "./search";
import { parseCsv, readSheet, SheetError } from "./sheet";
import { fold, unitOf, words } from "./text";
import { packSize, settle } from "./units";

const product = (code: string, name: string, pack: string | null = null, unit: string | null = null, keywords: string | null = null): SearchProduct => ({ id: `id_${code}`, code, name, pack, unit, keywords });
const SAMPLE = SAMPLE_PRODUCTS.map((p) => product(p.code, p.name, p.pack || null, p.unit ?? null, p.keywords ?? null));
const index = new ProductIndex(SAMPLE);
const code = (id: string | null) => (id ? index.get(id)!.code : null);

describe("comparing text", () => {
  it("reads Arabic digits, drops marks and treats the letter forms people mix as one", () => {
    expect(fold("١٢٫٥ كيلو")).toBe("12.5 كيلو");
    expect(fold("أَرُزّ")).toBe(fold("ارز"));
    expect(fold("طحينة")).toBe(fold("طحينه"));
    expect(fold("Crème")).toBe("creme");
  });

  it("knows a unit however it is written", () => {
    for (const w of ["ctn", "CTNS", "cartons", "كرتون", "كراتين"]) expect(unitOf(w)?.unit).toBe("carton");
    expect(unitOf("كيلو")).toEqual({ unit: "kg", kind: "weight" });
    expect(unitOf("ltr")?.unit).toBe("l");
    expect(unitOf("rice")).toBeNull();
    expect(words("2kg Basmati-Rice x 5 CTNS")).toEqual(["2", "kg", "basmati", "rice", "5", "carton"]);
  });
});

describe("finding products", () => {
  it("finds a product by its words, in either language, and by a spelling that is a little off", () => {
    expect(index.search("basmati rice 20kg")[0]!.product.code).toBe("FB-1002");
    expect(index.search("أرز بسمتي ٢٠ كيلو")[0]!.product.code).toBe("FB-1002");
    expect(index.search("sunflwer oil 5 L")[0]!.product.code).toBe("FB-1010");
    expect(index.search("mozarella shredded")[0]!.product.code).toBe("FB-1076");
    expect(index.search("xylophone")).toEqual([]);
  });

  it("takes a product code written in the order as decisive", () => {
    expect(index.search("pls send bm-3020 x 10")[0]).toMatchObject({ score: 1, product: { code: "BM-3020" } });
    expect(index.findByCode("ap 4010")?.name).toBe("Brake Pads Front BP-520");
  });

  it("searches a list of twelve thousand products quickly", () => {
    const kinds = ["Rice", "Oil", "Flour", "Sugar", "Cement", "Paint", "Filter", "Cable", "Gloves", "Tiles", "Juice", "Tea"];
    const big = new ProductIndex(Array.from({ length: 12_000 }, (_, i) => product(`SKU-${i}`, `${kinds[i % kinds.length]} Brand${i % 97} Type${i % 13}`, `${(i % 24) + 1} x ${(i % 5) + 1} kg`, "carton")));
    const started = Date.now();
    for (let i = 0; i < 100; i++) expect(big.search(`${kinds[i % kinds.length]} brand${i % 97} type${i % 13} ${(i % 24) + 1} x ${(i % 5) + 1} kg`)[0]!.score).toBeGreaterThan(0.8);
    expect(big.search("SKU-11999")[0]!.product.code).toBe("SKU-11999");
    expect(Date.now() - started).toBeLessThan(3000);
  });
});

describe("units and pack sizes", () => {
  it("reads a pack size as companies write it", () => {
    expect(packSize("12 x 1 L")).toEqual({ count: 12, amount: 12_000, kind: "volume" });
    expect(packSize("6x1.8L")).toEqual({ count: 6, amount: 10_800, kind: "volume" });
    expect(packSize("50 kg")).toEqual({ count: 1, amount: 50_000, kind: "weight" });
    expect(packSize("24 pcs")).toEqual({ count: 24, amount: null, kind: null });
    expect(packSize("")).toBeNull();
  });

  it("takes an unstated unit as the selling unit and a matching one as it is", () => {
    expect(settle({ quantity: 5, unit: null }, { pack: "20 kg", unit: "bag" })).toMatchObject({ quantity: 5, unit: "bag", flags: [] });
    expect(settle({ quantity: 5, unit: "ctns" }, { pack: "12 x 1 L", unit: "Carton" })).toMatchObject({ quantity: 5, unit: "carton", flags: [] });
    expect(settle({ quantity: 3, unit: "pcs" }, { pack: null, unit: "piece" })).toMatchObject({ quantity: 3, unit: "piece", flags: [] });
  });

  it("turns a weight into whole selling units, and flags what does not divide", () => {
    expect(settle({ quantity: 100, unit: "kg" }, { pack: "50 kg", unit: "bag" })).toMatchObject({ quantity: 2, unit: "bag", flags: [], converted: true });
    expect(settle({ quantity: 24, unit: "litre" }, { pack: "12 x 1 L", unit: "carton" })).toMatchObject({ quantity: 2, unit: "carton", flags: [] });
    expect(settle({ quantity: 30, unit: "kg" }, { pack: "50 kg", unit: "bag" })).toMatchObject({ quantity: 30, unit: "kg", flags: ["quantity"] });
    expect(settle({ quantity: 30, unit: "kg" }, { pack: null, unit: "bag" })).toMatchObject({ flags: ["unit"] });
  });

  it("flags a unit that is not how the product is sold, and a missing quantity", () => {
    expect(settle({ quantity: 3, unit: "box" }, { pack: "12 x 1 L", unit: "carton" })).toMatchObject({ quantity: 3, unit: "box", flags: ["unit"] });
    expect(settle({ quantity: 6, unit: "pcs" }, { pack: "24 x 500 ml", unit: "carton" })).toMatchObject({ flags: ["unit"] });
    expect(settle({ quantity: null, unit: null }, { pack: "50 kg", unit: "bag" })).toMatchObject({ quantity: null, unit: "bag", flags: ["quantity"] });
    expect(settle({ quantity: 0, unit: "bag" }, null)).toMatchObject({ flags: ["quantity"] });
  });
});

describe("reading spreadsheets", () => {
  it("reads CSV with quotes, semicolons and a byte order mark", () => {
    expect(parseCsv('\ufeffCode,Name,Pack\r\nA1,"Rice, basmati","5 kg"\r\n\r\nA2,"He said ""hi""",\r\n').rows).toEqual([
      ["Code", "Name", "Pack"],
      ["A1", "Rice, basmati", "5 kg"],
      ["A2", 'He said "hi"', ""],
    ]);
    expect(parseCsv("code;name\nA1;Rice 1,5 kg\n").rows[1]).toEqual(["A1", "Rice 1,5 kg"]);
  });

  it("reads an Excel workbook: shared strings, numbers, Arabic, and cells that were left empty", () => {
    const sheet = readSheet("order.xlsx", workbook([["Item", "Qty", "Unit"], ["Basmati rice 20kg & more", 5, "bag"], ["ماء صغير", 10, null], [null, null, null], ["Sugar", 0.1 + 0.2, "kg"]]));
    expect(sheet.name).toBe("Order");
    expect(sheet.rows).toEqual([
      ["Item", "Qty", "Unit"],
      ["Basmati rice 20kg & more", "5", "bag"],
      ["ماء صغير", "10", ""],
      ["Sugar", "0.3", "kg"],
    ]);
  });

  it("reads inline strings and rich text, and refuses what is not a workbook", () => {
    const file = zip({
      "xl/workbook.xml": '<workbook><sheets><sheet name="S" sheetId="1" r:id="rId9"/></sheets></workbook>',
      "xl/_rels/workbook.xml.rels": '<Relationships><Relationship Id="rId9" Target="worksheets/data.xml"/></Relationships>',
      "xl/sharedStrings.xml": "<sst><si><r><t>Tile </t></r><r><t>adhesive</t></r></si></sst>",
      "xl/worksheets/data.xml": '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="inlineStr"><is><t>40 bags</t></is></c></row></sheetData></worksheet>',
    });
    expect(readSheet("x.xlsx", file).rows).toEqual([["Tile adhesive", "", "40 bags"]]);
    expect(() => readSheet("old.xls", Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0]))).toThrow(SheetError);
    expect(() => readSheet("x.xlsx", zip({ "readme.txt": "hello" }))).toThrow(/not an Excel workbook/);
    expect(() => readSheet("big.csv", Buffer.alloc(6 * 1024 * 1024, 65))).toThrow(/too large/);
  });
});

describe("reading an order by rules", () => {
  it("finds the quantity wherever it is written, and leaves the size in the product", () => {
    const read = (s: string) => {
      const a = parseLine(s)!;
      return [a.search, a.quantity, a.unit];
    };
    expect(read("10 ctn water 500ml")).toEqual(["water 500 ml", 10, "ctn"]);
    expect(read("sunflower oil 1.8L x5")).toEqual(["sunflower oil 1.8 L", 5, null]);
    expect(read("5 x basmati rice 20kg")).toEqual(["basmati rice 20 kg", 5, null]);
    expect(read("- cement 50kg 20 bags")).toEqual(["cement 50 kg", 20, "bags"]);
    expect(read("3. tomato paste - 12")).toEqual(["tomato paste", 12, null]);
    expect(read("A4 paper 80gsm 5 box")).toEqual(["A4 paper 80gsm", 5, "box"]);
    expect(read("2 kg sugar")).toEqual(["sugar", 2, "kg"]);
    expect(read("٣ كيس أرز بسمتي ٢٠ كيلو")).toEqual(["أرز بسمتي 20 كيلو", 3, "كيس"]);
    expect(read("tahini")).toEqual(["tahini", null, null]);
    expect(parseLine("12")).toBeNull();
  });

  it("splits a message into lines, and a line into items only when each has a number", () => {
    expect(parseOrderText("2 ctn water, 3 bags rice\nrice, basmati 5\n").map((a) => a.asWritten)).toEqual(["2 ctn water", "3 bags rice", "rice, basmati 5"]);
  });

  it("matches what is clear, and flags what is not instead of guessing", () => {
    const lines = readByRules({ source: "text", text: "Good morning, order for tomorrow please:\n10 ctn water 500ml\n2 ctn tomato paste\n100 kg white sugar fine 50kg\nsunflower oil tin\n4 ctn pepsi max\n3 box olive oil pomace\nDeliver before 10 am. Thanks", index }).lines;
    expect(lines.map((l) => [code(l.productId), l.quantity, l.unit, l.confidence, l.flags])).toEqual([
      ["FB-1080", 10, "carton", "high", []],
      // Two pack sizes fit, so a person chooses.
      [expect.stringMatching(/^FB-104[01]$/), 2, "carton", "low", ["product"]],
      // 100 kg of a product sold in 50 kg bags is 2 bags, worked out and shown for a second look.
      ["FB-1020", 2, "bag", "medium", []],
      ["FB-1012", null, "tin", "medium", ["quantity"]],
      [null, 4, "carton", "low", ["product"]],
      ["FB-1015", 3, "box", "medium", ["unit"]],
    ]);
    expect(lines[1]!.alternativeIds.length).toBeGreaterThan(0);
    expect(lines[2]!.note).toContain("100 kg asked");
  });

  it("reads a sheet by its columns, in English or Arabic, and skips the totals", () => {
    const asked = parseOrderSheet([["Purchase order 118", "", "", ""], ["Item code", "Description", "Qty", "UOM"], ["BM-3001", "OPC cement", "200", "bag"], ["", "Tile adhesive grey", "40 bags", ""], ["", "Total", "240", ""]]);
    expect(asked.map((a) => [a.code, a.search, a.quantity, a.unit])).toEqual([
      ["BM-3001", "OPC cement", 200, "bag"],
      [null, "Tile adhesive grey", 40, "bags"],
    ]);
    expect(parseOrderSheet([["الصنف", "الكمية"], ["ماء صغير", "١٠"]])[0]).toMatchObject({ search: "ماء صغير", quantity: 10 });
    // No column names: each row is read as a line of text.
    expect(parseOrderSheet([["water 500ml", "10 ctn"]]).map((a) => [a.search, a.quantity])).toEqual([["water 500 ml", 10]]);
  });

  it("trusts a written code, unless the words beside it describe something else", () => {
    const ask = (codeWritten: string, search: string) => chooseByScore({ asWritten: search, search, code: codeWritten, quantity: 1, unit: null, unclear: null }, index);
    expect(ask("AP-4010", "brake pads front")).toMatchObject({ confidence: "high", flags: [] });
    expect(ask("AP-4010", "basmati rice 20 kg")).toMatchObject({ confidence: "low", flags: ["product"] });
  });

  it("cannot read a PDF without the assistant, and says so", async () => {
    await expect(new BasicOrderReader().read({ source: "pdf", pdf: Buffer.from("%PDF-1.4"), index })).rejects.toBeInstanceOf(UnreadableOrder);
  });
});

/** A fetch that answers like the Messages API, one scripted answer per request. */
function fakeApi(answers: Array<unknown | Error>) {
  const calls: Array<Record<string, any>> = [];
  const fetchImpl: typeof fetch = async (_input, init) => {
    calls.push(JSON.parse(String(init?.body)));
    const answer = answers[Math.min(calls.length - 1, answers.length - 1)];
    if (answer instanceof Error) return new Response(JSON.stringify({ type: "error", error: { type: "api_error", message: answer.message } }), { status: 500, headers: { "content-type": "application/json" } });
    return new Response(JSON.stringify({ id: "msg_1", type: "message", role: "assistant", model: "m", content: [{ type: "text", text: JSON.stringify(answer) }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }), { status: 200, headers: { "content-type": "application/json" } });
  };
  return { calls, reader: new AnthropicOrderReader({ apiKey: "test-key", model: "m", fetch: fetchImpl }) };
}
const extracted = (lines: Array<Partial<{ written: string; product: string; code: string | null; quantity: number | null; unit: string | null; unclear: string | null }>>, customer: string | null = null) => ({
  customer,
  lines: lines.map((l) => ({ written: "", product: "", code: null, quantity: null, unit: null, unclear: null, ...l })),
});
/** The mark the second request gave a product on a line. */
const markOf = (call: Record<string, any>, productCode: string, line: number): string => {
  const text = call.messages[0].content[0].text as string;
  const block = text.split(/^Line \d+: /m)[line]!;
  return new RegExp(`^\\s+(\\w+) \\| ${productCode} \\|`, "m").exec(block)![1]!;
};

describe("reading an order with the assistant", () => {
  it("lists the order, searches the product list itself, and lets the assistant choose among what it found", async () => {
    const api = fakeApi([]);
    const first = extracted([{ written: "١٠ كرتون ماء صغير", product: "drinking water small 500 ml", quantity: 10, unit: "carton" }, { written: "سكر ١٠٠ كيلو", product: "white sugar fine", quantity: 100, unit: "kg" }], "مطعم البيت");
    // The second answer is built from the marks in the second request, as the model would read them.
    let second: unknown;
    const fetchImpl: typeof fetch = async (_input, init) => {
      const body = JSON.parse(String(init?.body));
      api.calls.push(body);
      if (api.calls.length === 2) {
        second = { lines: [{ line: 1, choice: markOf(body, "FB-1080", 1), confidence: "high", unclear: [], reason: null, alternatives: [markOf(body, "FB-1081", 1)] }, { line: 2, choice: markOf(body, "FB-1020", 2), confidence: "medium", unclear: [], reason: "The order does not say bag or carton; the 50 kg bag fits 100 kg.", alternatives: [] }] };
      }
      return new Response(JSON.stringify({ id: "msg", type: "message", role: "assistant", model: "m", content: [{ type: "text", text: JSON.stringify(api.calls.length === 1 ? first : second) }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }), { status: 200, headers: { "content-type": "application/json" } });
    };
    const reader = new AnthropicOrderReader({ apiKey: "test-key", model: "m", fetch: fetchImpl });
    const out = await reader.read({ source: "text", text: "١٠ كرتون ماء صغير\nسكر ١٠٠ كيلو", index });
    expect(out).toMatchObject({ reader: "assistant", customer: "مطعم البيت", notice: null });
    expect(out.lines.map((l) => [l.asWritten, code(l.productId), l.quantity, l.unit, l.confidence, l.flags])).toEqual([
      ["١٠ كرتون ماء صغير", "FB-1080", 10, "carton", "high", []],
      ["سكر ١٠٠ كيلو", "FB-1020", 2, "bag", "medium", []],
    ]);
    expect(code(out.lines[0]!.alternativeIds[0]!)).toBe("FB-1081");
    // The product list never travels whole: only the few products found for each line.
    expect(JSON.stringify(api.calls[0])).not.toContain("FB-1080");
    expect((api.calls[1]!.messages[0].content[0].text as string).match(/ \| (FB|PK|BM|AP)-\d+ \| /g)!.length).toBeLessThanOrEqual(16);
    expect(api.calls[0]!.output_config.format.type).toBe("json_schema");
  });

  it("sends a PDF as a document, and flags a line when the assistant is unsure or points outside its list", async () => {
    const api = fakeApi([
      extracted([{ written: "Tomato paste 2 ctn", product: "tomato paste", quantity: 2, unit: "carton" }, { written: "Cement 200 bags", product: "cement", quantity: 200, unit: "bag" }, { written: "Same oil as last week", product: "oil", unclear: "The order points at an earlier order." }]),
      { lines: [{ line: 1, choice: "A1", confidence: "low", unclear: [], reason: "Two pack sizes fit.", alternatives: ["A2"] }, { line: 2, choice: "Z9", confidence: "high", unclear: [], reason: null, alternatives: [] }, { line: 3, choice: null, confidence: "low", unclear: ["product", "quantity"], reason: null, alternatives: [] }] },
    ]);
    const out = await api.reader.read({ source: "pdf", pdf: Buffer.from("%PDF-1.4 test"), index });
    expect(api.calls[0]!.messages[0].content[0]).toMatchObject({ type: "document", source: { type: "base64", media_type: "application/pdf", data: Buffer.from("%PDF-1.4 test").toString("base64") } });
    expect(out.lines[0]).toMatchObject({ confidence: "low", flags: ["product"], note: "Two pack sizes fit." });
    // A mark that is not on the line's list is no decision: the rules choose, and three cements tie.
    expect(out.lines[1]).toMatchObject({ confidence: "low", flags: ["product"] });
    expect(out.lines[2]).toMatchObject({ productId: null, quantity: null, confidence: "low" });
    expect(out.lines[2]!.flags.sort()).toEqual(["product", "quantity"]);
    expect(out.lines[2]!.note).toContain("earlier order");
  });

  it("falls back to the rules for text when the assistant cannot be reached, and says so; a PDF cannot be read", async () => {
    const api = fakeApi([new Error("down")]);
    const out = await api.reader.read({ source: "text", text: "10 ctn water 500ml", index });
    expect(out).toMatchObject({ reader: "basic", notice: expect.stringContaining("simple rules") });
    expect(code(out.lines[0]!.productId)).toBe("FB-1080");
    await expect(api.reader.read({ source: "pdf", pdf: Buffer.from("%PDF-1.4"), index })).rejects.toBeInstanceOf(UnreadableOrder);
  }, 20_000);

  it("keeps the assistant's reading when only the choosing fails", async () => {
    const api = fakeApi([extracted([{ written: "ماء صغير ١٠", product: "drinking water 500 ml", quantity: 10, unit: "carton" }]), new Error("down")]);
    const out = await api.reader.read({ source: "text", text: "ماء صغير ١٠", index });
    expect(out).toMatchObject({ reader: "assistant", notice: expect.stringContaining("simple rules") });
    expect(out.lines[0]).toMatchObject({ quantity: 10, unit: "carton" });
    expect(code(out.lines[0]!.productId)).toBe("FB-1080");
  }, 20_000);
});
