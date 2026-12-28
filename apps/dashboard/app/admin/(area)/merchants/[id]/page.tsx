import { MerchantPage } from "@/components/admin-area/merchant";

export const metadata = { title: "Merchant" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <MerchantPage id={decodeURIComponent(id)} />;
}
