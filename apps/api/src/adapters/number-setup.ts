import { type BusinessProfile, type BusinessProfilePatch, CloudApiError, type PhoneNumberInfo } from "@ordr/whatsapp";
import type { NumberSetupApi } from "../ports";

/**
 * Stand-in for Meta's number management in development and tests: a number starts unverified and
 * pending, the code is always 123456, and a new display name is approved on the spot.
 */
export class FakeNumberSetupApi implements NumberSetupApi {
  private readonly numbers = new Map<string, PhoneNumberInfo>();
  private readonly profiles = new Map<string, BusinessProfile>();
  readonly uploads: Array<{ appId: string; bytes: number; mimeType: string }> = [];

  private number(id: string): PhoneNumberInfo {
    let n = this.numbers.get(id);
    if (!n) this.numbers.set(id, (n = { status: "PENDING", verifiedName: "New business", nameStatus: "APPROVED", codeVerificationStatus: "NOT_VERIFIED", qualityRating: "UNKNOWN" }));
    return n;
  }

  async numberInfo(phoneNumberId: string): Promise<PhoneNumberInfo> {
    return { ...this.number(phoneNumberId) };
  }
  async requestCode(phoneNumberId: string): Promise<void> {
    if (this.number(phoneNumberId).codeVerificationStatus === "VERIFIED") throw new CloudApiError(400, 100, undefined, "the number is already verified");
  }
  async verifyCode(phoneNumberId: string, _accessToken: string, code: string): Promise<void> {
    if (code !== "123456") throw new CloudApiError(400, 100, undefined, "that code is not right");
    this.number(phoneNumberId).codeVerificationStatus = "VERIFIED";
  }
  async registerNumber(phoneNumberId: string): Promise<void> {
    const n = this.number(phoneNumberId);
    if (n.codeVerificationStatus !== "VERIFIED") throw new CloudApiError(400, 100, undefined, "verify the number before registering it");
    n.status = "CONNECTED";
    if (n.newDisplayName) {
      n.verifiedName = n.newDisplayName;
      n.newDisplayName = undefined;
      n.newNameStatus = undefined;
    }
  }
  async setDisplayName(phoneNumberId: string, _accessToken: string, name: string): Promise<void> {
    Object.assign(this.number(phoneNumberId), { newDisplayName: name, newNameStatus: "APPROVED" });
  }
  async businessProfile(phoneNumberId: string): Promise<BusinessProfile> {
    return { ...this.profiles.get(phoneNumberId) };
  }
  async updateBusinessProfile(phoneNumberId: string, _accessToken: string, patch: BusinessProfilePatch): Promise<void> {
    const { pictureHandle, ...rest } = patch;
    this.profiles.set(phoneNumberId, { ...this.profiles.get(phoneNumberId), ...rest, ...(pictureHandle ? { pictureUrl: `https://example.invalid/${encodeURIComponent(pictureHandle)}` } : {}) });
  }
  async appId(): Promise<string> {
    return "fake_app";
  }
  async uploadProfilePicture(appId: string, _accessToken: string, file: { data: Uint8Array; mimeType: string }): Promise<string> {
    this.uploads.push({ appId, bytes: file.data.byteLength, mimeType: file.mimeType });
    return `picture_${this.uploads.length}`;
  }
}
