import { describe, expect, it } from "vitest";
import { AnthropicListReader, parseList } from "./list-reader";

describe("parseList", () => {
  it("reads one item per line or between commas, with the number as the quantity", () => {
    expect(parseList("milk\n2 bread\neggs x3\n- 4x yoghurt\n1. tomato paste\n7up 2")).toEqual([
      { name: "milk", quantity: 1, size: undefined },
      { name: "bread", quantity: 2, size: undefined },
      { name: "eggs", quantity: 3, size: undefined },
      { name: "yoghurt", quantity: 4, size: undefined },
      { name: "tomato paste", quantity: 1, size: undefined },
      { name: "7up", quantity: 2, size: undefined },
    ]);
    expect(parseList("rice, sugar and salt; 3 bottles of water").map((l) => [l.name, l.quantity])).toEqual([["rice", 1], ["sugar", 1], ["salt", 1], ["water", 3]]);
  });

  it("keeps a weight or volume as the size asked for, not as a number of packs", () => {
    expect(parseList("2 kg rice\n500g butter\ncoca cola 1.5 l\n2 large onions")).toEqual([
      { name: "rice", quantity: 1, size: "2 kg" },
      { name: "butter", quantity: 1, size: "500 g" },
      { name: "coca cola", quantity: 1, size: "1.5 l" },
      { name: "large onions", quantity: 2, size: undefined },
    ]);
  });

  it("reads Arabic lists, caps what a line can ask for and how long a list can be", () => {
    expect(parseList("حليب، ٢ خبز").map((l) => [l.name, l.quantity])).toEqual([["حليب", 1], ["خبز", 2]]);
    expect(parseList("900 water")[0]!.quantity).toBe(50);
    expect(parseList(Array.from({ length: 80 }, (_, i) => `item${i}`).join("\n"))).toHaveLength(60);
    expect(parseList("  \n,\n-")).toEqual([]);
  });
});

/** A fetch that records the request and answers like the Messages API. */
function fakeApi(answer: unknown, status = 200) {
  const calls: Array<Record<string, unknown>> = [];
  const fetchImpl: typeof fetch = async (_input, init) => {
    calls.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
    return new Response(JSON.stringify(answer), { status, headers: { "content-type": "application/json" } });
  };
  return { calls, fetchImpl };
}
const message = (text: string, stop = "end_turn") => ({ id: "msg_1", type: "message", role: "assistant", model: "claude-opus-5-5", content: [{ type: "text", text }], stop_reason: stop, usage: { input_tokens: 1, output_tokens: 1 } });
const CATALOG = [
  { id: "prod_milk", name: "Fresh milk, 1 litre", priceMinor: 650 },
  { id: "prod_laban", name: "Laban, 1 litre", priceMinor: 600 },
];

describe("AnthropicListReader", () => {
  it("shows the catalogue under short codes, sends the photo, and maps the chosen codes back to products", async () => {
    const api = fakeApi(message(JSON.stringify({ items: [{ asked: "milk", quantity: 2, product: "p1", alternatives: ["p2", "p9", "p1"] }, { asked: "saffron", quantity: 0, product: null, alternatives: [] }] })));
    const reader = new AnthropicListReader({ apiKey: "k", model: "claude-opus-5-5", fetch: api.fetchImpl });
    const lines = await reader.read({ photo: { mediaType: "image/jpeg", data: "QUJD" }, catalog: CATALOG, currency: "AED" });
    expect(lines).toEqual([
      { name: "milk", quantity: 2, productId: "prod_milk", alternativeIds: ["prod_laban"] },
      { name: "saffron", quantity: 1, productId: undefined, alternativeIds: [] },
    ]);
    const body = api.calls[0]!;
    const system = JSON.stringify(body.system);
    expect(system).toContain("p1 | Fresh milk, 1 litre | 6.50");
    expect(system).not.toContain("prod_milk");
    expect(body.system).toMatchObject([{ cache_control: { type: "ephemeral" } }]);
    const content = (body.messages as Array<{ content: Array<{ type: string }> }>)[0]!.content;
    expect(content.map((c) => c.type)).toEqual(["image", "text"]);
    expect(body.output_config).toMatchObject({ format: { type: "json_schema" } });
  });

  it("falls back to reading the typed list itself when the model fails or answers nonsense", async () => {
    const failing = new AnthropicListReader({ apiKey: "k", model: "claude-opus-5-5", fetch: fakeApi({ type: "error", error: { type: "authentication_error", message: "bad key" } }, 401).fetchImpl });
    expect(await failing.read({ text: "2 milk, bread", catalog: CATALOG, currency: "AED" })).toEqual([{ name: "milk", quantity: 2, size: undefined }, { name: "bread", quantity: 1, size: undefined }]);
    const odd = new AnthropicListReader({ apiKey: "k", model: "claude-opus-5-5", fetch: fakeApi(message("not json")).fetchImpl });
    expect((await odd.read({ text: "milk", catalog: CATALOG, currency: "AED" })).map((l) => l.name)).toEqual(["milk"]);
    const refused = new AnthropicListReader({ apiKey: "k", model: "claude-opus-5-5", fetch: fakeApi(message("", "refusal")).fetchImpl });
    expect(await refused.read({ photo: { mediaType: "image/png", data: "QUJD" }, catalog: CATALOG, currency: "AED" })).toEqual([]);
  });
});
