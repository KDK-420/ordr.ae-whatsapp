import { OrderReview } from "@/components/desk/review";

export const metadata = { title: "Check an order" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <OrderReview id={decodeURIComponent(id)} />;
}
