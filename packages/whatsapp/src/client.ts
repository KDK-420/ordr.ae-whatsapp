import type { OutboundMessage } from "./outbound";
import { type DownloadedMedia, type DownloadMediaOptions, type MarkReadOptions, MediaError, type MessageSender, type SendResult, type SendTarget } from "./sender";

export interface CloudApiClientOptions {
  graphVersion?: string;
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  /** Request timeout in milliseconds. */
  timeoutMs?: number;
}

export class CloudApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: number | undefined,
    public readonly subcode: number | undefined,
    message: string,
    public readonly fbtraceId?: string,
  ) {
    super(message);
    this.name = "CloudApiError";
  }
}

export interface TemplateSummary {
  id?: string;
  name: string;
  language: string;
  status: string;
  category?: string;
  rejectedReason?: string;
}

interface TemplateListResponse {
  data?: Array<{ id: string; name: string; language: string; status: string; category?: string; rejected_reason?: string }>;
  paging?: { next?: string };
}

/** A business phone number as Meta sees it. Every field is as Meta reports it, in capitals ("CONNECTED", "APPROVED"). */
export interface PhoneNumberInfo {
  /** "CONNECTED" once the number is registered and can send and receive; "PENDING" before that. */
  status?: string;
  displayPhone?: string;
  /** The display name on the number. `nameStatus` says whether Meta approved it. */
  verifiedName?: string;
  nameStatus?: string;
  /** A name change waiting for Meta's review, and where that review stands. */
  newDisplayName?: string;
  newNameStatus?: string;
  /** "VERIFIED" once the code sent to the SIM was entered. */
  codeVerificationStatus?: string;
  qualityRating?: string;
}

/** What customers see when they open the business in WhatsApp. */
export interface BusinessProfile {
  about?: string;
  address?: string;
  description?: string;
  email?: string;
  websites?: string[];
  vertical?: string;
  pictureUrl?: string;
}

export type BusinessProfilePatch = Omit<BusinessProfile, "pictureUrl"> & {
  /** From `uploadProfilePicture`. */
  pictureHandle?: string;
};

interface RequestOptions {
  /** Meta's upload endpoint wants "OAuth" where everything else takes "Bearer". */
  auth?: "Bearer" | "OAuth";
  headers?: Record<string, string>;
  /** Bytes sent as they are, in place of a JSON body. */
  raw?: Uint8Array;
  timeoutMs?: number;
}

/** Minimal Meta WhatsApp Cloud API client. One instance serves every tenant; tokens travel with each call. */
export class CloudApiClient implements MessageSender {
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;

  constructor(opts: CloudApiClientOptions = {}) {
    const version = opts.graphVersion ?? "v23.0";
    this.baseUrl = opts.baseUrl ?? `https://graph.facebook.com/${version}`;
    this.fetchImpl = opts.fetchImpl ?? fetch;
    this.timeoutMs = opts.timeoutMs ?? 10_000;
  }

  async send(target: SendTarget, message: OutboundMessage): Promise<SendResult> {
    const body = { messaging_product: "whatsapp", recipient_type: "individual", to: target.to, ...message };
    const res = await this.post<{ messages: Array<{ id: string }> }>(target.phoneNumberId, target.accessToken, body);
    const id = res.messages?.[0]?.id;
    if (!id) throw new CloudApiError(200, undefined, undefined, "Cloud API response did not include a message id");
    return { providerMessageId: id };
  }

  /**
   * Marks the message read and, when a reply is on its way, shows the typing indicator. Meta dismisses
   * the indicator when the reply is sent or after 25 seconds.
   */
  async markRead(target: Omit<SendTarget, "to">, messageId: string, opts: MarkReadOptions = {}): Promise<void> {
    await this.post(target.phoneNumberId, target.accessToken, {
      messaging_product: "whatsapp",
      status: "read",
      message_id: messageId,
      ...(opts.typing ? { typing_indicator: { type: "text" } } : {}),
    });
  }

  /**
   * Fetches a received media file. Meta answers GET /{media-id} with a short-lived URL and the file's
   * size, then the URL itself needs the same bearer token. The size is checked before the second
   * request when Meta reports it, and again on the bytes that arrive.
   */
  async downloadMedia(mediaId: string, accessToken: string, opts: DownloadMediaOptions = {}): Promise<DownloadedMedia> {
    const info = await this.request<{ url?: string; mime_type?: string; sha256?: string; file_size?: number }>("GET", encodeURIComponent(mediaId), accessToken);
    if (!info.url) throw new MediaError("unavailable", `Meta returned no download URL for media ${mediaId}`);
    if (opts.maxBytes !== undefined && typeof info.file_size === "number" && info.file_size > opts.maxBytes) {
      throw new MediaError("too_large", `media ${mediaId} is ${info.file_size} bytes, limit ${opts.maxBytes}`);
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.max(this.timeoutMs, 30_000));
    try {
      const res = await this.fetchImpl(info.url, { method: "GET", headers: { authorization: `Bearer ${accessToken}` }, signal: controller.signal });
      if (!res.ok) throw new CloudApiError(res.status, undefined, undefined, `media download failed: HTTP ${res.status}`);
      const data = Buffer.from(await res.arrayBuffer());
      if (opts.maxBytes !== undefined && data.length > opts.maxBytes) throw new MediaError("too_large", `media ${mediaId} is ${data.length} bytes, limit ${opts.maxBytes}`);
      return { data, mimeType: info.mime_type ?? res.headers.get("content-type") ?? "application/octet-stream", sha256: info.sha256 };
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Submits a template for review. Meta needs example values for every placeholder, and for a
   * picture header an example picture, uploaded first (`uploadProfilePicture` returns such a handle).
   * Returns the template id and its initial review status (usually PENDING).
   */
  async createTemplate(
    wabaId: string,
    accessToken: string,
    definition: { name: string; language: string; category: string; body: string; examples: string[]; buttons?: string[]; headerImageHandle?: string },
  ): Promise<TemplateSummary> {
    const components: Array<Record<string, unknown>> = [
      ...(definition.headerImageHandle ? [{ type: "HEADER", format: "IMAGE", example: { header_handle: [definition.headerImageHandle] } }] : []),
      { type: "BODY", text: definition.body, ...(definition.examples.length ? { example: { body_text: [definition.examples] } } : {}) },
    ];
    // Answer buttons under the message. A tap comes back as a "button" message carrying the payload set when sending.
    if (definition.buttons?.length) components.push({ type: "BUTTONS", buttons: definition.buttons.map((text) => ({ type: "QUICK_REPLY", text })) });
    const res = await this.request<{ id: string; status: string; category?: string }>("POST", `${wabaId}/message_templates`, accessToken, {
      name: definition.name,
      language: definition.language,
      category: definition.category,
      components,
    });
    return { id: res.id, name: definition.name, language: definition.language, status: res.status, category: res.category ?? definition.category };
  }

  /** Every template on the WhatsApp Business Account with its review status. Meta answers "NONE" as the reason for one it did not reject; that is left out. */
  async listTemplates(wabaId: string, accessToken: string): Promise<TemplateSummary[]> {
    const fields = "id,name,language,status,category,rejected_reason";
    const out: TemplateSummary[] = [];
    let path: string | undefined = `${wabaId}/message_templates?fields=${fields}&limit=100`;
    while (path) {
      const res: TemplateListResponse = await this.request<TemplateListResponse>("GET", path, accessToken);
      for (const t of res.data ?? []) {
        out.push({ id: t.id, name: t.name, language: t.language, status: t.status, category: t.category, rejectedReason: t.rejected_reason && t.rejected_reason !== "NONE" ? t.rejected_reason : undefined });
      }
      const next = res.paging?.next;
      path = next ? next.replace(`${this.baseUrl}/`, "") : undefined;
      if (path && path.startsWith("http")) break; // a different host: stop rather than loop forever
    }
    return out;
  }

  /** How the number stands with Meta: registered or not, its display name and that name's review, its quality. */
  async numberInfo(phoneNumberId: string, accessToken: string): Promise<PhoneNumberInfo> {
    const fields = "status,display_phone_number,verified_name,name_status,new_display_name,new_name_status,code_verification_status,quality_rating";
    const r = await this.request<{
      status?: string;
      display_phone_number?: string;
      verified_name?: string;
      name_status?: string;
      new_display_name?: string;
      new_name_status?: string;
      code_verification_status?: string;
      quality_rating?: string;
    }>("GET", `${encodeURIComponent(phoneNumberId)}?fields=${fields}`, accessToken);
    return {
      status: r.status,
      displayPhone: r.display_phone_number,
      verifiedName: r.verified_name,
      nameStatus: r.name_status,
      newDisplayName: r.new_display_name,
      newNameStatus: r.new_name_status,
      codeVerificationStatus: r.code_verification_status,
      qualityRating: r.quality_rating,
    };
  }

  /** Sends the verification code to the SIM by SMS or a voice call. Meta refuses when the number is already verified. */
  async requestCode(phoneNumberId: string, accessToken: string, method: "SMS" | "VOICE", language = "en_US"): Promise<void> {
    await this.request("POST", `${encodeURIComponent(phoneNumberId)}/request_code?code_method=${method}&language=${encodeURIComponent(language)}`, accessToken);
  }

  async verifyCode(phoneNumberId: string, accessToken: string, code: string): Promise<void> {
    await this.request("POST", `${encodeURIComponent(phoneNumberId)}/verify_code`, accessToken, { code });
  }

  /**
   * Connects a verified number to the Cloud API. The six-digit PIN becomes the number's two-step
   * verification PIN, or must match the one it already has. Also what applies an approved display
   * name. Meta allows ten tries per number in 72 hours.
   */
  async registerNumber(phoneNumberId: string, accessToken: string, pin: string): Promise<void> {
    await this.request("POST", `${encodeURIComponent(phoneNumberId)}/register`, accessToken, { messaging_product: "whatsapp", pin });
  }

  /** Asks Meta to review a new display name. Once approved, the number is registered again to show it. */
  async setDisplayName(phoneNumberId: string, accessToken: string, name: string): Promise<void> {
    await this.request("POST", `${encodeURIComponent(phoneNumberId)}?new_display_name=${encodeURIComponent(name)}`, accessToken);
  }

  async businessProfile(phoneNumberId: string, accessToken: string): Promise<BusinessProfile> {
    const fields = "about,address,description,email,profile_picture_url,websites,vertical";
    const r = await this.request<{ data?: Array<{ about?: string; address?: string; description?: string; email?: string; profile_picture_url?: string; websites?: string[]; vertical?: string }> }>(
      "GET",
      `${encodeURIComponent(phoneNumberId)}/whatsapp_business_profile?fields=${fields}`,
      accessToken,
    );
    const p = r.data?.[0] ?? {};
    return { about: p.about, address: p.address, description: p.description, email: p.email, websites: p.websites, vertical: p.vertical, pictureUrl: p.profile_picture_url };
  }

  /** Changes only the fields given. */
  async updateBusinessProfile(phoneNumberId: string, accessToken: string, patch: BusinessProfilePatch): Promise<void> {
    const { pictureHandle, ...rest } = patch;
    await this.request("POST", `${encodeURIComponent(phoneNumberId)}/whatsapp_business_profile`, accessToken, {
      messaging_product: "whatsapp",
      ...rest,
      ...(pictureHandle ? { profile_picture_handle: pictureHandle } : {}),
    });
  }

  /** The Meta app a token belongs to: uploads are made under the app, not the number. */
  async appId(accessToken: string): Promise<string> {
    try {
      const app = await this.request<{ id?: string }>("GET", "app?fields=id", accessToken);
      if (app.id) return app.id;
    } catch {
      // Some tokens cannot read /app: ask what the token itself says.
    }
    const info = await this.request<{ data?: { app_id?: string } }>("GET", `debug_token?input_token=${encodeURIComponent(accessToken)}`, accessToken);
    if (!info.data?.app_id) throw new CloudApiError(200, undefined, undefined, "Meta did not say which app this token belongs to");
    return info.data.app_id;
  }

  /**
   * Uploads a JPEG or PNG through Meta's resumable upload and returns its handle, which
   * `updateBusinessProfile` then sets as the profile picture.
   */
  async uploadProfilePicture(appId: string, accessToken: string, file: { data: Uint8Array; mimeType: string }): Promise<string> {
    const name = file.mimeType === "image/png" ? "profile.png" : "profile.jpg";
    const session = await this.request<{ id?: string }>("POST", `${encodeURIComponent(appId)}/uploads?file_name=${name}&file_length=${file.data.byteLength}&file_type=${encodeURIComponent(file.mimeType)}`, accessToken);
    if (!session.id) throw new CloudApiError(200, undefined, undefined, "Meta did not open an upload");
    const done = await this.request<{ h?: string }>("POST", session.id, accessToken, undefined, { auth: "OAuth", headers: { file_offset: "0", "content-type": "application/octet-stream" }, raw: file.data, timeoutMs: Math.max(this.timeoutMs, 60_000) });
    if (!done.h) throw new CloudApiError(200, undefined, undefined, "Meta did not return the uploaded picture");
    return done.h;
  }

  private post<T>(phoneNumberId: string, accessToken: string, body: unknown): Promise<T> {
    return this.request<T>("POST", `${phoneNumberId}/messages`, accessToken, body);
  }

  private async request<T>(method: "GET" | "POST", path: string, accessToken: string, body?: unknown, opts: RequestOptions = {}): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? this.timeoutMs);
    try {
      const res = await this.fetchImpl(`${this.baseUrl}/${path}`, {
        method,
        headers: { "content-type": "application/json", authorization: `${opts.auth ?? "Bearer"} ${accessToken}`, ...opts.headers },
        body: opts.raw ?? (body === undefined ? undefined : JSON.stringify(body)),
        signal: controller.signal,
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: { message: string; code?: number; error_subcode?: number; fbtrace_id?: string; error_user_title?: string; error_user_msg?: string };
      } & T;
      if (!res.ok || json.error) {
        const e = json.error;
        // "Invalid parameter" alone says nothing: Meta puts what is actually wrong in the text meant for people.
        const detail = [e?.error_user_title, e?.error_user_msg].filter(Boolean).join(": ");
        const message = e?.message ? (detail && !e.message.includes(detail) ? `${e.message}: ${detail}` : e.message) : `HTTP ${res.status}`;
        throw new CloudApiError(res.status, e?.code, e?.error_subcode, message, e?.fbtrace_id);
      }
      return json;
    } finally {
      clearTimeout(timer);
    }
  }
}
