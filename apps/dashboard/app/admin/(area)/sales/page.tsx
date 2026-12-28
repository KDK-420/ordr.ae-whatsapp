import { AdminSales } from "@/components/admin-sales";

export const metadata = { title: "Sales" };

export default function Page() {
  return (
    <div className="max-w-6xl">
      <AdminSales />
    </div>
  );
}
