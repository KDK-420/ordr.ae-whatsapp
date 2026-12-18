"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { getHomepage, publishHomepage, type HomepageDraft, type HomeSection, type PublicStore } from "@/lib/suite";
import { StoreFrame } from "./store/chrome";
import { StoreHome } from "./store/pages";

const labels: Record<HomeSection, string> = {
  featured: "Featured products",
  categories: "Menu categories",
  events: "Event catering",
  about: "Brand story",
  steps: "How to order",
};
const allSections = Object.keys(labels) as HomeSection[];
const field = "mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-normal";
const button = "rounded-md border border-slate-300 px-3 py-2 hover:bg-slate-100 disabled:opacity-40";

function draftOf(store: PublicStore): HomepageDraft {
  return { layout: store.homepage, headline: store.headline ?? "", about: store.about ?? "", heroImageUrl: store.heroImageUrl ?? "" };
}

// A separate viewport makes the real storefront's responsive breakpoints apply inside the editor.
function Preview({ store, draft, mobile }: { store: PublicStore; draft: HomepageDraft; mobile: boolean }) {
  const [body, setBody] = useState<HTMLElement>();
  const { layout, headline, about, heroImageUrl } = draft;
  const products = store.categories.flatMap((c) => c.items);
  const featured = layout.featuredIds.length ? layout.featuredIds.flatMap((id) => products.filter((p) => p.id === id)) : store.featured;
  const preview = {
    ...store,
    homepage: layout,
    headline: headline.trim() || undefined,
    about: about.trim() || undefined,
    heroImageUrl: /^https?:\/\//i.test(heroImageUrl.trim()) ? heroImageUrl.trim() : undefined,
    featured,
  };
  return (
    <div className="flex-1 overflow-auto bg-slate-100 p-2">
      <iframe
        title="Homepage preview"
        srcDoc="<!doctype html><html><head></head><body></body></html>"
        width={mobile ? 390 : 1280}
        className="mx-auto h-full bg-white"
        onLoad={(event) => {
          const doc = event.currentTarget.contentDocument;
          if (!doc) return;
          document.querySelectorAll('link[rel="stylesheet"], style').forEach((node) => doc.head.append(node.cloneNode(true)));
          doc.documentElement.className = document.documentElement.className;
          doc.body.className = document.body.className;
          setBody(doc.body);
        }}
      />
      {body &&
        createPortal(
          <div inert>
            <StoreFrame preview store={preview} base={`/site/${store.slug}`}>
              <StoreHome />
            </StoreFrame>
          </div>,
          body,
        )}
    </div>
  );
}

export function HomepageEditor({ id, onClose }: { id: string; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [store, setStore] = useState<PublicStore>();
  const [draft, setDraft] = useState<HomepageDraft>();
  const [mobile, setMobile] = useState(true);
  const [showPreview, setShowPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    dialog.current?.showModal();
    getHomepage(id)
      .then((data) => {
        setStore(data);
        setDraft(draftOf(data));
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Could not load homepage"));
  }, [id]);

  function update(change: Partial<HomepageDraft>) {
    if (!draft) return;
    setDraft({ ...draft, ...change });
    setSaved(false);
    setError("");
  }
  function arrange(sections: HomeSection[]) {
    if (draft) update({ layout: { ...draft.layout, sections } });
  }
  async function publish() {
    if (!draft) return;
    setBusy(true);
    setError("");
    try {
      const data = await publishHomepage(id, draft);
      setStore(data);
      setDraft(draftOf(data));
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not publish homepage");
    } finally {
      setBusy(false);
    }
  }
  const layout = draft?.layout;
  const sections = layout?.sections.filter((s) => store?.events || s !== "events") ?? [];
  const picks = layout?.featuredIds ?? [];
  const products = store?.categories.flatMap((c) => c.items) ?? [];
  return (
    <dialog
      ref={dialog}
      aria-label="Homepage editor"
      onKeyDown={(e) => e.stopPropagation()}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
      className="m-auto h-[96dvh] max-h-none w-[98vw] max-w-none rounded-xl bg-white text-sm text-slate-900 backdrop:bg-slate-900/50"
    >
      <div className="flex h-full flex-col">
        <header className="flex flex-wrap items-center gap-2 border-b border-slate-200 p-3">
          <strong className="mr-auto">Homepage · {store?.name}</strong>
          <button className={`${button} md:hidden`} onClick={() => setShowPreview(!showPreview)}>
            {showPreview ? "Edit" : "Preview"}
          </button>
          <button className={button} onClick={onClose} disabled={busy}>
            Close
          </button>
        </header>
        {store && draft && layout ? (
          <div className="flex min-h-0 flex-1">
            <fieldset disabled={busy} className={`${showPreview ? "hidden" : "block"} w-full min-w-0 space-y-4 overflow-y-auto p-5 md:block md:w-80 lg:w-96`}>
              <label className="block font-semibold">
                Template
                <select className={field} value={layout.template} onChange={(e) => update({ layout: { ...layout, template: e.target.value === "cafe" ? "cafe" : "classic" } })}>
                  <option value="classic">Classic</option>
                  <option value="cafe">Premium Café</option>
                </select>
              </label>
              <p className="text-xs text-slate-600">Headline, description and image also update Settings → Website. Leave fields blank for defaults.</p>
              <label className="block">
                Headline
                <input className={field} maxLength={120} value={draft.headline} onChange={(e) => update({ headline: e.target.value })} />
              </label>
              <label className="block">
                Description / brand story
                <textarea className={field} rows={4} maxLength={1200} value={draft.about} onChange={(e) => update({ about: e.target.value })} />
              </label>
              <label className="block">
                Hero image URL
                <input type="url" placeholder="https://" className={field} maxLength={500} value={draft.heroImageUrl} onChange={(e) => update({ heroImageUrl: e.target.value })} />
              </label>
              <label className="block">
                Menu button
                <input className={field} maxLength={36} value={layout.menuLabel} onChange={(e) => update({ layout: { ...layout, menuLabel: e.target.value } })} />
              </label>
              {store.events && (
                <label className="block">
                  Events button
                  <input className={field} maxLength={36} value={layout.eventLabel} onChange={(e) => update({ layout: { ...layout, eventLabel: e.target.value } })} />
                </label>
              )}
              <h3 className="font-semibold">Sections</h3>
              {[...sections, ...allSections.filter((s) => !sections.includes(s))]
                .filter((s) => store.events || s !== "events")
                .map((s) => {
                  const index = sections.indexOf(s);
                  function move(delta: number) {
                    const next = sections.filter((key) => key !== s);
                    next.splice(index + delta, 0, s);
                    arrange(next);
                  }
                  return (
                    <div key={s} className="flex items-center gap-2">
                      <label className="mr-auto">
                        <input type="checkbox" checked={index >= 0} onChange={() => arrange(index < 0 ? [...sections, s] : sections.filter((key) => key !== s))} /> {labels[s]}
                      </label>
                      {index >= 0 && (
                        <>
                          <button className={button} aria-label={`Move ${labels[s]} up`} disabled={!index} onClick={() => move(-1)}>
                            ↑
                          </button>
                          <button className={button} aria-label={`Move ${labels[s]} down`} disabled={index === sections.length - 1} onClick={() => move(1)}>
                            ↓
                          </button>
                        </>
                      )}
                    </div>
                  );
                })}
              {sections.includes("featured") && (
                <>
                  <h3 className="font-semibold">Featured products · {picks.length}/4</h3>
                  <p className="text-xs text-slate-600">Select in display order. Clear all to use automatic picks.</p>
                  {picks.map((key) => (
                    <button key={key} className={`${button} block w-full text-left`} onClick={() => update({ layout: { ...layout, featuredIds: picks.filter((v) => v !== key) } })}>
                      Remove · {products.find((p) => p.id === key)?.name}
                    </button>
                  ))}
                  <select
                    aria-label="Add featured product"
                    className={field}
                    value=""
                    disabled={picks.length >= 4}
                    onChange={(e) => update({ layout: { ...layout, featuredIds: [...picks, e.target.value] } })}
                  >
                    <option value="" disabled>
                      {products.length ? "Add a product" : "No active products"}
                    </option>
                    {store.categories.map((c) => (
                      <optgroup label={c.name} key={c.id}>
                        {c.items
                          .filter((p) => !picks.includes(p.id))
                          .map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name} · {p.price}
                            </option>
                          ))}
                      </optgroup>
                    ))}
                  </select>
                </>
              )}
            </fieldset>
            <div className={`${showPreview ? "flex" : "hidden"} min-w-0 flex-1 flex-col md:flex`}>
              <div className="flex items-center justify-center gap-3 p-2">
                <span>Preview</span>
                {["Mobile", "Desktop"].map((name) => (
                  <button key={name} className={`${button} aria-pressed:bg-slate-200`} aria-pressed={mobile === (name === "Mobile")} onClick={() => setMobile(name === "Mobile")}>
                    {name}
                  </button>
                ))}
              </div>
              <Preview store={store} draft={draft} mobile={mobile} />
            </div>
          </div>
        ) : (
          !error && <p className="p-5">Loading homepage…</p>
        )}
        <footer className="flex items-center gap-3 border-t border-slate-200 p-3">
          {error && (
            <p role="alert" className="text-red-700">
              {error}
            </p>
          )}
          {saved && (
            <p role="status" className="text-green-800">
              Homepage published.
            </p>
          )}
          <button className="ml-auto shrink-0 rounded-md bg-slate-900 px-4 py-3 font-semibold text-white disabled:opacity-50" disabled={!draft || busy || saved} onClick={publish}>
            {busy ? "Publishing…" : "Publish homepage"}
          </button>
        </footer>
      </div>
    </dialog>
  );
}
