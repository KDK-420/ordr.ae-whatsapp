/** What a model costs, in US dollars per million tokens. Cache writes are for the 5-minute cache the assistant uses. */
export interface ModelPrice {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
}

const price = (input: number, output: number, cacheRead = input * 0.1): ModelPrice => ({ input, output, cacheRead, cacheWrite: input * 1.25 });

/**
 * Anthropic's published API prices for the models the assistant can run on (ANTHROPIC_MODEL, and the
 * models a refused request falls back to). Update this table when the model or its price changes:
 * a model that is not listed here is reported as "not priced" instead of being guessed.
 */
const PRICES: Record<string, ModelPrice> = {
  "claude-opus-5-5": price(4, 20, 0.2),
  "claude-opus-5": price(5, 25),
  "claude-opus-4-8": price(5, 25),
  "claude-opus-4-7": price(5, 25),
  "claude-sonnet-5-5": price(2, 10, 0.1),
  "claude-sonnet-5": price(2, 10),
  "claude-haiku-5-5": price(0.1, 0.5),
  "claude-fable-5-2": price(8, 40, 0.2),
};

// Longest id first, so "claude-opus-5-5" is not read as "claude-opus-5".
const IDS = Object.keys(PRICES).sort((a, b) => b.length - a.length);

/** The price of a model id as the API reports it (the id may carry a date suffix); undefined when it is not in the table. */
export function priceOf(model: string): ModelPrice | undefined {
  // Only a date may follow the id: a newer model ("claude-opus-5-6") must not be costed at an older one's price.
  const id = IDS.find((k) => model === k || (model.startsWith(`${k}-`) && /^\d{8}$/.test(model.slice(k.length + 1))));
  return id ? PRICES[id] : undefined;
}

export interface TokenCounts {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
}

/** US dollars for a number of tokens at a model's price. */
export function tokenCostUsd(p: ModelPrice, t: TokenCounts): number {
  return (t.inputTokens * p.input + t.outputTokens * p.output + t.cacheReadTokens * p.cacheRead + t.cacheWriteTokens * p.cacheWrite) / 1_000_000;
}
