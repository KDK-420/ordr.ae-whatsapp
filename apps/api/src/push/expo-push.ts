import type { AppConfig } from "../config";

/** Expo push tokens look like ExponentPushToken[xxxxxxxx] (older apps) or ExpoPushToken[xxxxxxxx]. */
export const EXPO_TOKEN = /^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_-]{10,200}\]$/;

export interface ExpoPushMessage {
  to: string;
  title: string;
  body: string;
  data: Record<string, string | number>;
}

/** Per message, in the order sent: "gone" means Expo says the app was removed or the token is dead. */
export type ExpoPushResult = { token: string; status: "ok" } | { token: string; status: "gone" | "error"; message: string };

export interface ExpoPushSender {
  send(messages: ExpoPushMessage[]): Promise<ExpoPushResult[]>;
}

const EXPO_SEND_URL = "https://exp.host/--/api/v2/push/send";
/** Expo takes at most 100 messages a request. */
const BATCH = 100;

type Ticket = { status: "ok"; id: string } | { status: "error"; message?: string; details?: { error?: string } };

/** Sends through Expo's push service, which hands each message to Apple or Google for the app's project. */
export class HttpExpoPushSender implements ExpoPushSender {
  constructor(
    private readonly config: Pick<AppConfig, "EXPO_ACCESS_TOKEN">,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async send(messages: ExpoPushMessage[]): Promise<ExpoPushResult[]> {
    const out: ExpoPushResult[] = [];
    for (let i = 0; i < messages.length; i += BATCH) {
      const batch = messages.slice(i, i + BATCH);
      out.push(...(await this.sendBatch(batch)));
    }
    return out;
  }

  private async sendBatch(batch: ExpoPushMessage[]): Promise<ExpoPushResult[]> {
    const failAll = (message: string): ExpoPushResult[] => batch.map((m) => ({ token: m.to, status: "error", message }));
    let res: Response;
    try {
      res = await this.fetchImpl(EXPO_SEND_URL, {
        method: "POST",
        headers: {
          accept: "application/json",
          "content-type": "application/json",
          ...(this.config.EXPO_ACCESS_TOKEN ? { authorization: `Bearer ${this.config.EXPO_ACCESS_TOKEN}` } : {}),
        },
        body: JSON.stringify(batch.map((m) => ({ ...m, sound: "default", priority: "high", ttl: 60 * 60 }))),
        signal: AbortSignal.timeout(10_000),
      });
    } catch (err) {
      return failAll(err instanceof Error ? err.message : String(err));
    }
    const json = (await res.json().catch(() => null)) as { data?: Ticket[]; errors?: Array<{ message?: string }> } | null;
    if (!res.ok || !Array.isArray(json?.data)) return failAll(json?.errors?.[0]?.message ?? `expo answered ${res.status}`);
    return batch.map((m, i): ExpoPushResult => {
      const t = json.data![i];
      if (!t) return { token: m.to, status: "error", message: "no ticket" };
      if (t.status === "ok") return { token: m.to, status: "ok" };
      return { token: m.to, status: t.details?.error === "DeviceNotRegistered" ? "gone" : "error", message: t.message ?? t.details?.error ?? "error" };
    });
  }
}

export class FakeExpoPushSender implements ExpoPushSender {
  readonly sent: ExpoPushMessage[] = [];
  /** token -> what Expo "answers" for it */
  readonly answer = new Map<string, "gone" | "error">();

  async send(messages: ExpoPushMessage[]): Promise<ExpoPushResult[]> {
    return messages.map((m) => {
      const a = this.answer.get(m.to);
      if (a) return { token: m.to, status: a, message: a === "gone" ? "DeviceNotRegistered" : "MessageRateExceeded" };
      this.sent.push(m);
      return { token: m.to, status: "ok" };
    });
  }
}
