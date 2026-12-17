import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { StoreFrame } from "@/components/store/chrome";
import { StoreEventsPage } from "@/components/store/events";
import { storeBase } from "@/lib/hosts";
import { loadStore, storeSeo } from "@/lib/store-server";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ lang?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const store = await loadStore((await params).slug);
  return store?.events ? { title: { absolute: `Events | ${store.name}` }, description: `Book ${store.name} for your event: choose a package, a date and a time.`, ...storeSeo(store, "/events") } : { title: "Not found" };
}

/** Event requests: a package, a free date and time, and the details the team needs. Served at <host>/events. */
export default async function EventsPage({ params, searchParams }: Props) {
  const [{ slug }, { lang }] = await Promise.all([params, searchParams]);
  const store = await loadStore(slug, lang);
  if (!store?.events) notFound();
  return (
    <StoreFrame store={store} base={storeBase((await headers()).get("host") ?? "", slug)}>
      <StoreEventsPage />
    </StoreFrame>
  );
}
