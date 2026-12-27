import type { Prisma, PrismaClient } from "@prisma/client";
import type { EnquiryRepository, NewWebsiteEnquiry, WebsiteEnquiry } from "../enquiries/types";

type Row = Prisma.WebsiteEnquiryGetPayload<object>;

const toEnquiry = (r: Row): WebsiteEnquiry => ({
  id: r.id,
  name: r.name,
  company: r.company,
  phone: r.phone,
  email: r.email,
  businessType: r.businessType,
  city: r.city,
  message: r.message,
  page: r.page,
  lang: r.lang === "ar" ? "ar" : "en",
  handledAt: r.handledAt,
  handledBy: r.handledBy,
  createdAt: r.createdAt,
});

export class PrismaEnquiryRepository implements EnquiryRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async create(input: NewWebsiteEnquiry): Promise<WebsiteEnquiry> {
    return toEnquiry(await this.prisma.websiteEnquiry.create({ data: input }));
  }

  async list(limit: number): Promise<WebsiteEnquiry[]> {
    return (await this.prisma.websiteEnquiry.findMany({ orderBy: { createdAt: "desc" }, take: limit })).map(toEnquiry);
  }

  async countOpen(): Promise<number> {
    return this.prisma.websiteEnquiry.count({ where: { handledAt: null } });
  }

  async setHandled(id: string, by: string | null): Promise<WebsiteEnquiry | null> {
    const found = await this.prisma.websiteEnquiry.findUnique({ where: { id } });
    if (!found) return null;
    return toEnquiry(await this.prisma.websiteEnquiry.update({ where: { id }, data: { handledAt: by ? new Date() : null, handledBy: by } }));
  }
}
