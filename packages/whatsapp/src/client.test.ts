import { describe, expect, it } from "vitest";
import { CloudApiClient, CloudApiError } from "./client";
import { text } from "./outbound";

type Call = { url: string; init: RequestInit };

function fakeFetch(responses: Array<{ status?: number; body: unknown }>) {
  const calls: Call[] = [];
  const impl = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    const next = responses.shift() ?? { body: {} };
    return new Response(JSON.stringify(next.body), { status: next.status ?? 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  return { impl, calls };
}

describe("CloudApiClient", () => {
  it("sends messages to the phone number's /messages endpoint with the bearer token", async () => {
    const { impl, calls } = fakeFetch([{ body: { messages: [{ id: "wamid.1" }] } }]);
    const client = new CloudApiClient({ fetchImpl: impl, graphVersion: "v23.0" });
    const res = await client.send({ phoneNumberId: "123", accessToken: "tok", to: "9715" }, text("hi"));
    expect(res).toEqual({ providerMessageId: "wamid.1" });
    expect(calls[0]!.url).toBe("https://graph.facebook.com/v23.0/123/messages");
    expect((calls[0]!.init.headers as Record<string, string>).authorization).toBe("Bearer tok");
    expect(JSON.parse(calls[0]!.init.body as string)).toMatchObject({ messaging_product: "whatsapp", to: "9715", type: "text" });
  });

  it("marks a message read, with the typing indicator only when a reply is coming", async () => {
    const { impl, calls } = fakeFetch([{ body: { success: true } }, { body: { success: true } }]);
    const client = new CloudApiClient({ fetchImpl: impl, graphVersion: "v23.0" });
    await client.markRead({ phoneNumberId: "123", accessToken: "tok" }, "wamid.in", { typing: true });
    await client.markRead({ phoneNumberId: "123", accessToken: "tok" }, "wamid.in");
    expect(calls[0]!.url).toBe("https://graph.facebook.com/v23.0/123/messages");
    expect(JSON.parse(calls[0]!.init.body as string)).toEqual({ messaging_product: "whatsapp", status: "read", message_id: "wamid.in", typing_indicator: { type: "text" } });
    expect(JSON.parse(calls[1]!.init.body as string)).toEqual({ messaging_product: "whatsapp", status: "read", message_id: "wamid.in" });
  });

  it("surfaces Meta errors with code and subcode", async () => {
    const { impl } = fakeFetch([{ status: 400, body: { error: { message: "Invalid parameter", code: 100, error_subcode: 33, fbtrace_id: "tr" } } }]);
    const client = new CloudApiClient({ fetchImpl: impl });
    await expect(client.send({ phoneNumberId: "123", accessToken: "tok", to: "9715" }, text("hi"))).rejects.toMatchObject({
      name: "CloudApiError",
      status: 400,
      code: 100,
      subcode: 33,
    } satisfies Partial<CloudApiError>);
  });

  it("submits templates with body examples and lists them across pages", async () => {
    const { impl, calls } = fakeFetch([
      { body: { id: "t1", status: "PENDING", category: "UTILITY" } },
      { body: { data: [{ id: "t1", name: "ordr_order_status", language: "en", status: "APPROVED", category: "UTILITY" }], paging: { next: "https://graph.facebook.com/v23.0/waba/message_templates?after=abc" } } },
      { body: { data: [{ id: "t2", name: "ordr_order_status", language: "ar", status: "REJECTED", rejected_reason: "INVALID_FORMAT" }] } },
    ]);
    const client = new CloudApiClient({ fetchImpl: impl, graphVersion: "v23.0" });
    const created = await client.createTemplate("waba", "tok", { name: "ordr_order_status", language: "en", category: "UTILITY", body: "Order #{{1}} is {{2}}.", examples: ["1", "ready"] });
    expect(created).toEqual({ id: "t1", name: "ordr_order_status", language: "en", status: "PENDING", category: "UTILITY" });
    expect(calls[0]!.url).toBe("https://graph.facebook.com/v23.0/waba/message_templates");
    expect(JSON.parse(calls[0]!.init.body as string)).toEqual({
      name: "ordr_order_status",
      language: "en",
      category: "UTILITY",
      components: [{ type: "BODY", text: "Order #{{1}} is {{2}}.", example: { body_text: [["1", "ready"]] } }],
    });

    const listed = await client.listTemplates("waba", "tok");
    expect(listed.map((t) => `${t.language}:${t.status}`)).toEqual(["en:APPROVED", "ar:REJECTED"]);
    expect(listed[1]!.rejectedReason).toBe("INVALID_FORMAT");
    expect(calls[1]!.init.method).toBe("GET");
    expect(calls[2]!.url).toContain("after=abc");
  });

  it("passes on what Meta says is wrong, and leaves out the reason \"NONE\"", async () => {
    let n = 0;
    const impl = (async () => {
      n++;
      if (n === 1) return new Response(JSON.stringify({ error: { message: "Invalid parameter", code: 100, error_subcode: 2388299, error_user_title: "Message template format is incorrect", error_user_msg: "Variables can't be at the start or end of the template." } }), { status: 400, headers: { "content-type": "application/json" } });
      return new Response(JSON.stringify({ data: [{ id: "t1", name: "a", language: "en", status: "APPROVED", rejected_reason: "NONE" }] }), { status: 200, headers: { "content-type": "application/json" } });
    }) as typeof fetch;
    const client = new CloudApiClient({ fetchImpl: impl, graphVersion: "v23.0" });
    await expect(client.createTemplate("waba", "tok", { name: "a", language: "en", category: "UTILITY", body: "{{1}} hello", examples: ["x"] })).rejects.toThrow("Invalid parameter: Message template format is incorrect: Variables can't be at the start or end of the template.");
    expect((await client.listTemplates("waba", "tok"))[0]!.rejectedReason).toBeUndefined();
  });

  it("adds answer buttons to a template when it has them", async () => {
    const bodies: unknown[] = [];
    const impl = (async (_url: string | URL | Request, init?: RequestInit) => {
      bodies.push(JSON.parse(init!.body as string));
      return new Response(JSON.stringify({ id: "t9", status: "PENDING" }), { status: 200, headers: { "content-type": "application/json" } });
    }) as typeof fetch;
    const client = new CloudApiClient({ fetchImpl: impl, graphVersion: "v23.0" });
    await client.createTemplate("waba", "tok", { name: "ordr_staff_invite", language: "en", category: "UTILITY", body: "Event {{1}}. Tap Yes or No below to answer.", examples: ["42"], buttons: ["Yes, accept", "No, decline"] });
    expect((bodies[0] as { components: unknown[] }).components[1]).toEqual({ type: "BUTTONS", buttons: [{ type: "QUICK_REPLY", text: "Yes, accept" }, { type: "QUICK_REPLY", text: "No, decline" }] });
  });

  it("puts a picture above a template when it has an example picture, before the text and the buttons", async () => {
    const bodies: unknown[] = [];
    const impl = (async (_url: string | URL | Request, init?: RequestInit) => {
      bodies.push(JSON.parse(init!.body as string));
      return new Response(JSON.stringify({ id: "t10", status: "PENDING" }), { status: 200, headers: { "content-type": "application/json" } });
    }) as typeof fetch;
    const client = new CloudApiClient({ fetchImpl: impl, graphVersion: "v23.0" });
    await client.createTemplate("waba", "tok", { name: "ordr_weekly_offers", language: "en", category: "MARKETING", body: "Offers from {{1}}: {{2}}. Reply to order.", examples: ["Demo", "Fruit"], buttons: ["Stop offers"], headerImageHandle: "4::aW1hZ2U=" });
    expect((bodies[0] as { components: Array<{ type: string }> }).components.map((c) => c.type)).toEqual(["HEADER", "BODY", "BUTTONS"]);
    expect((bodies[0] as { components: unknown[] }).components[0]).toEqual({ type: "HEADER", format: "IMAGE", example: { header_handle: ["4::aW1hZ2U="] } });
  });

  it("downloads media in two steps, both with the bearer token, and refuses files over the limit", async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const impl = (async (url: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(url), init: init ?? {} });
      if (calls.length === 1) {
        return new Response(JSON.stringify({ url: "https://lookaside.fbsbx.com/whatsapp_business/attachments/?mid=m1", mime_type: "image/jpeg", sha256: "abc", file_size: 3, id: "m1" }), { status: 200, headers: { "content-type": "application/json" } });
      }
      return new Response(Buffer.from([1, 2, 3]), { status: 200, headers: { "content-type": "image/jpeg" } });
    }) as typeof fetch;
    const client = new CloudApiClient({ fetchImpl: impl, graphVersion: "v23.0" });
    const media = await client.downloadMedia("m1", "tok", { maxBytes: 10 });
    expect(media).toMatchObject({ mimeType: "image/jpeg", sha256: "abc" });
    expect([...media.data]).toEqual([1, 2, 3]);
    expect(calls[0]!.url).toBe("https://graph.facebook.com/v23.0/m1");
    expect(calls[1]!.url).toBe("https://lookaside.fbsbx.com/whatsapp_business/attachments/?mid=m1");
    expect((calls[1]!.init.headers as Record<string, string>).authorization).toBe("Bearer tok");

    // Meta's reported size stops the second request before any bytes are fetched.
    calls.length = 0;
    await expect(client.downloadMedia("m1", "tok", { maxBytes: 2 })).rejects.toMatchObject({ name: "MediaError", code: "too_large" });
    expect(calls).toHaveLength(1);
  });
  it("reads how a number stands with Meta, verifies and registers it, and asks for a new display name", async () => {
    const { impl, calls } = fakeFetch([
      { body: { status: "PENDING", display_phone_number: "+971 50 111 1111", verified_name: "Lucky Shrub", name_status: "APPROVED", code_verification_status: "NOT_VERIFIED", quality_rating: "UNKNOWN", id: "123" } },
      { body: { success: true } },
      { body: { success: true } },
      { body: { success: true } },
      { body: { success: true } },
    ]);
    const client = new CloudApiClient({ fetchImpl: impl, graphVersion: "v23.0" });
    expect(await client.numberInfo("123", "tok")).toEqual({ status: "PENDING", displayPhone: "+971 50 111 1111", verifiedName: "Lucky Shrub", nameStatus: "APPROVED", newDisplayName: undefined, newNameStatus: undefined, codeVerificationStatus: "NOT_VERIFIED", qualityRating: "UNKNOWN" });
    expect(calls[0]!.url).toContain("/123?fields=status,display_phone_number,verified_name,name_status,new_display_name,new_name_status");
    await client.requestCode("123", "tok", "SMS");
    expect(calls[1]!.url).toBe("https://graph.facebook.com/v23.0/123/request_code?code_method=SMS&language=en_US");
    await client.verifyCode("123", "tok", "123456");
    expect(calls[2]!.url).toBe("https://graph.facebook.com/v23.0/123/verify_code");
    expect(JSON.parse(calls[2]!.init.body as string)).toEqual({ code: "123456" });
    await client.registerNumber("123", "tok", "212834");
    expect(calls[3]!.url).toBe("https://graph.facebook.com/v23.0/123/register");
    expect(JSON.parse(calls[3]!.init.body as string)).toEqual({ messaging_product: "whatsapp", pin: "212834" });
    await client.setDisplayName("123", "tok", "RAZAT Cafe & Events");
    expect(calls[4]!.url).toBe("https://graph.facebook.com/v23.0/123?new_display_name=RAZAT%20Cafe%20%26%20Events");
    expect(calls[4]!.init.method).toBe("POST");
  });

  it("reads and changes the business profile, and uploads a profile picture under the token's app", async () => {
    const { impl, calls } = fakeFetch([
      { body: { data: [{ about: "Coffee for your event", profile_picture_url: "https://pps.example/p.jpg", websites: ["https://razat.example/"], messaging_product: "whatsapp" }] } },
      { body: { success: true } },
      { status: 400, body: { error: { message: "Unsupported get request", code: 100 } } },
      { body: { data: { app_id: "999", is_valid: true } } },
      { body: { id: "upload:abc?sig=xyz" } },
      { body: { h: "2:c2FtcGxl" } },
    ]);
    const client = new CloudApiClient({ fetchImpl: impl, graphVersion: "v23.0" });
    expect(await client.businessProfile("123", "tok")).toMatchObject({ about: "Coffee for your event", pictureUrl: "https://pps.example/p.jpg", websites: ["https://razat.example/"] });
    await client.updateBusinessProfile("123", "tok", { about: "Open daily", pictureHandle: "2:c2FtcGxl" });
    expect(calls[1]!.url).toBe("https://graph.facebook.com/v23.0/123/whatsapp_business_profile");
    expect(JSON.parse(calls[1]!.init.body as string)).toEqual({ messaging_product: "whatsapp", about: "Open daily", profile_picture_handle: "2:c2FtcGxl" });
    // /app is refused for this token, so the token itself is asked.
    expect(await client.appId("tok")).toBe("999");
    expect(calls[3]!.url).toBe("https://graph.facebook.com/v23.0/debug_token?input_token=tok");
    const bytes = new Uint8Array([1, 2, 3, 4]);
    expect(await client.uploadProfilePicture("999", "tok", { data: bytes, mimeType: "image/png" })).toBe("2:c2FtcGxl");
    expect(calls[4]!.url).toBe("https://graph.facebook.com/v23.0/999/uploads?file_name=profile.png&file_length=4&file_type=image%2Fpng");
    expect(calls[5]!.url).toBe("https://graph.facebook.com/v23.0/upload:abc?sig=xyz");
    expect(calls[5]!.init.headers).toMatchObject({ authorization: "OAuth tok", file_offset: "0" });
    expect(calls[5]!.init.body).toBe(bytes);
  });
});
