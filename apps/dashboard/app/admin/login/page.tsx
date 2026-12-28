import type { Metadata } from "next";
import { AdminSignIn } from "@/components/admin-area/sign-in";
import { LIGHT_ONLY_SCRIPT } from "@/lib/boot";

export const metadata: Metadata = { title: "Admin sign-in", robots: { index: false, follow: false } };

export default function Page() {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: LIGHT_ONLY_SCRIPT }} />
      <AdminSignIn />
    </>
  );
}
