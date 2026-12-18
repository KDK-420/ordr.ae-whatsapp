import { z } from "zod";

/** A JSON Schema object as OpenAPI 3.1 uses it. */
export type JsonSchema = Record<string, unknown>;

export interface Param {
  name: string;
  description: string;
  required?: boolean;
  schema?: JsonSchema;
  example?: unknown;
}

/** One documented route. Paths use OpenAPI braces: "/v1/store/{slug}". */
export interface Endpoint {
  method: "get" | "post" | "patch" | "put" | "delete";
  path: string;
  tag: string;
  summary: string;
  description?: string;
  /** "public": no login. "staff": a Bearer token from POST /merchant/auth/login. */
  auth: "public" | "staff";
  /** Path parameters; any brace in the path without an entry here is documented as a plain string. */
  params?: Param[];
  query?: Param[];
  /** The JSON body: a zod schema (preferred, the one the route really parses) or a JSON Schema. */
  body?: z.ZodType | JsonSchema;
  bodyExample?: unknown;
  /** Status of a successful call (default 200). */
  status?: number;
  /** Shape of a successful JSON answer. */
  response?: JsonSchema;
  responseExample?: unknown;
  responseDescription?: string;
  /** For answers that are not JSON (a picture, an event stream). */
  responseContentType?: string;
  /** Error statuses worth calling out besides the usual 400/401. */
  errors?: number[];
}

const isZod = (v: unknown): v is z.ZodType => typeof v === "object" && v !== null && "safeParse" in v && typeof (v as { safeParse: unknown }).safeParse === "function";

/** JSON Schema of what a zod schema accepts (its input side: defaults are optional). */
export function fromZod(schema: z.ZodType): JsonSchema {
  const json = z.toJSONSchema(schema, { io: "input", unrepresentable: "any", target: "draft-2020-12" }) as JsonSchema;
  delete json.$schema;
  return json;
}

const toSchema = (v: z.ZodType | JsonSchema): JsonSchema => (isZod(v) ? fromZod(v) : v);

// Small builders so the endpoint lists read like the answers they describe.
export const str = (description?: string, extra: JsonSchema = {}): JsonSchema => ({ type: "string", ...(description ? { description } : {}), ...extra });
export const int = (description?: string, extra: JsonSchema = {}): JsonSchema => ({ type: "integer", ...(description ? { description } : {}), ...extra });
export const num = (description?: string): JsonSchema => ({ type: "number", ...(description ? { description } : {}) });
export const bool = (description?: string): JsonSchema => ({ type: "boolean", ...(description ? { description } : {}) });
export const money = (description = "Amount in fils (minor units): 1250 is AED 12.50."): JsonSchema => ({ type: "integer", description });
export const dateTime = (description?: string): JsonSchema => str(description, { format: "date-time" });
export const nullable = (s: JsonSchema): JsonSchema => ({ anyOf: [s, { type: "null" }] });
export const arr = (items: JsonSchema, description?: string): JsonSchema => ({ type: "array", items, ...(description ? { description } : {}) });
export const oneOf = (values: readonly string[], description?: string): JsonSchema => ({ type: "string", enum: [...values], ...(description ? { description } : {}) });
export const ref = (name: string): JsonSchema => ({ $ref: `#/components/schemas/${name}` });
/** An object; every property is required unless its name ends in "?". */
export function obj(props: Record<string, JsonSchema>, description?: string): JsonSchema {
  const properties: Record<string, JsonSchema> = {};
  const required: string[] = [];
  for (const [key, value] of Object.entries(props)) {
    const optional = key.endsWith("?");
    const name = optional ? key.slice(0, -1) : key;
    properties[name] = value;
    if (!optional) required.push(name);
  }
  return { type: "object", properties, ...(required.length ? { required } : {}), ...(description ? { description } : {}) };
}
/** An object whose shape is not pinned down here (settings, free-form details). */
export const anyObject = (description?: string): JsonSchema => ({ type: "object", additionalProperties: true, ...(description ? { description } : {}) });

const ERROR_TEXT: Record<number, string> = {
  400: "The request was not valid. `message` says what to fix.",
  401: "No token, or the token is invalid or expired. Sign in again (or refresh before it expires).",
  403: "Signed in, but this login may not do that (for example a crew login, or the module is off for this business).",
  404: "Not found: the business, order or item does not exist, or is not published.",
  409: "The request conflicts with the current state (for example the order already moved on).",
  413: "The body is too large.",
  429: "Too many requests. Wait a moment and try again.",
  502: "WhatsApp (Meta) refused or did not answer. Try again; `message` says why.",
  503: "That feature is switched off on this server.",
};

export interface SpecOptions {
  title: string;
  version: string;
  description: string;
  serverUrl: string;
  tags: { name: string; description: string }[];
  schemas: Record<string, JsonSchema>;
}

/** Builds the OpenAPI 3.1 document for the endpoint lists. */
export function buildSpec(endpoints: readonly Endpoint[], opts: SpecOptions): JsonSchema {
  const paths: Record<string, Record<string, unknown>> = {};
  for (const ep of endpoints) {
    const named = new Map((ep.params ?? []).map((p) => [p.name, p]));
    const pathParams = [...ep.path.matchAll(/\{([^}]+)\}/g)].map((m) => {
      const name = m[1] as string;
      const p = named.get(name);
      return { name, in: "path", required: true, description: p?.description ?? name, schema: p?.schema ?? { type: "string" }, ...(p?.example !== undefined ? { example: p.example } : {}) };
    });
    const queryParams = (ep.query ?? []).map((p) => ({ name: p.name, in: "query", required: p.required ?? false, description: p.description, schema: p.schema ?? { type: "string" }, ...(p.example !== undefined ? { example: p.example } : {}) }));
    const status = String(ep.status ?? 200);
    const okContent = ep.responseContentType
      ? { [ep.responseContentType]: { schema: ep.response ?? { type: "string", format: "binary" } } }
      : ep.response || ep.responseExample !== undefined
        ? { "application/json": { schema: ep.response ?? {}, ...(ep.responseExample !== undefined ? { example: ep.responseExample } : {}) } }
        : undefined;
    const responses: Record<string, unknown> = {
      [status]: { description: ep.responseDescription ?? (status === "204" ? "Done, no content." : "OK"), ...(okContent && status !== "204" ? { content: okContent } : {}) },
    };
    const errorCodes = new Set<number>([...(ep.body ? [400] : []), ...(ep.auth === "staff" ? [401] : []), ...(ep.errors ?? [])]);
    for (const code of [...errorCodes].sort()) responses[String(code)] = { $ref: `#/components/responses/E${code}` };
    const op: Record<string, unknown> = {
      tags: [ep.tag],
      summary: ep.summary,
      ...(ep.description ? { description: ep.description } : {}),
      operationId: operationId(ep),
      ...(pathParams.length || queryParams.length ? { parameters: [...pathParams, ...queryParams] } : {}),
      ...(ep.body ? { requestBody: { required: true, content: { "application/json": { schema: toSchema(ep.body), ...(ep.bodyExample !== undefined ? { example: ep.bodyExample } : {}) } } } } : {}),
      responses,
      security: ep.auth === "staff" ? [{ bearer: [] }] : [],
    };
    (paths[ep.path] ??= {})[ep.method] = op;
  }
  const errorResponses = Object.fromEntries(
    Object.entries(ERROR_TEXT).map(([code, text]) => [`E${code}`, { description: text, content: { "application/json": { schema: ref("Error") } } }]),
  );
  return {
    openapi: "3.1.0",
    info: { title: opts.title, version: opts.version, description: opts.description },
    servers: [{ url: opts.serverUrl }],
    tags: opts.tags,
    paths,
    components: {
      securitySchemes: { bearer: { type: "http", scheme: "bearer", description: "The `token` from POST /merchant/auth/login." } },
      schemas: {
        Error: obj({ statusCode: int("The HTTP status."), message: { anyOf: [str(), arr(str())], description: "What went wrong, in words you can show." }, "error?": str("The status name.") }),
        ...opts.schemas,
      },
      responses: errorResponses,
    },
  };
}

function operationId(ep: Endpoint): string {
  const words = ep.path
    .replace(/^\/(v1|merchant)\//, "")
    .split(/[/{}-]+/)
    .filter(Boolean);
  return `${ep.method}${words.map((w) => w[0]!.toUpperCase() + w.slice(1)).join("")}${ep.path.startsWith("/merchant") ? "Staff" : ""}`;
}
