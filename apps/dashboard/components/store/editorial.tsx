"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { storeEvents, type StoreEventPackage } from "@/lib/suite";
import { useStore } from "./cart";

export function EditorialHero() {
  const { store, base } = useStore();
  const { design, menuLabel, eventLabel } = store.homepage;
  const desktop = store.heroImageUrl || store.theme.coverImageUrl || (store.slug === "razat-cafe" ? "/art/razat/hero.webp" : design?.mobileImage);
  const mobile = design?.mobileImage || desktop;
  return (
    <section className="editorial-hero" data-tone={design?.tone ?? "dark"}>
      {(desktop || mobile) && (
        <picture>
          {mobile && <source media="(max-width: 767px)" srcSet={mobile} />}
          {desktop && <img src={desktop} fetchPriority="high" alt="" />}
        </picture>
      )}
      <div className="editorial-copy">
        <h1 dir="auto">{store.headline || store.name}{design?.emphasis && <em className="block">{design.emphasis}</em>}</h1>
        {(design?.subtitle || store.theme.tagline) && <p dir="auto" className="mt-5">{design?.subtitle || store.theme.tagline}</p>}
        <div className="mt-7 flex flex-wrap gap-3 text-sm font-medium">
          <Link className="rounded-full bg-si px-6 py-3 text-white transition hover:bg-sp" href={`${base}/menu`}>{menuLabel || "Order coffee"} <span aria-hidden="true">↗</span></Link>
          {store.events && <Link className="rounded-full border border-current px-6 py-3 transition hover:underline" href={`${base}/events`}>{eventLabel || "Book a coffee station"}</Link>}
        </div>
      </div>
    </section>
  );
}

export function StationBanner() {
  const { store, base } = useStore();
  const [packages, setPackages] = useState<StoreEventPackage[]>([]);
  const [failed, setFailed] = useState(false);
  const design = store.homepage.design;
  const image = design?.stationImage || (store.slug === "razat-cafe" ? "/art/razat/station.webp" : undefined);
  useEffect(() => {
    let active = true;
    storeEvents(store.slug).then((data) => {
      if (active) setPackages(data.packages);
    }).catch(() => {
      if (active) setFailed(true);
    });
    return () => { active = false; };
  }, [store.slug]);
  const cheapest = packages.slice().sort((a, b) => a.totalMinor - b.totalMinor)[0];
  const cups = packages.map((p) => Number(/^(\d+) cups?$/i.exec(p.name)?.[1]));
  const range = cups.length > 1 && cups.every(Number.isFinite) ? `${Math.min(...cups)} to ${Math.max(...cups)} cups · ` : "";
  return (
    <section className="editorial-station relative isolate overflow-hidden bg-si text-white">
      {image && <img src={image} alt="" loading="lazy" className="absolute inset-0 -z-10 h-full w-full object-cover object-[65%_center]" />}
      <div className="relative mx-auto max-w-[90rem] px-6 py-14 md:px-12 md:py-20">
        <h2 className="max-w-lg">{design?.stationTitle || "The coffee station"}</h2>
        {cheapest && <p className="mt-3">{range}From {cheapest.total}</p>}
        {failed && <p className="mt-3 text-sm">Could not load package prices. View packages for details.</p>}
        <Link className="mt-6 inline-block rounded-full bg-sa px-6 py-3 text-sm font-medium text-si transition hover:bg-white" href={`${base}/events`}>Check availability ↗</Link>
      </div>
    </section>
  );
}
