import { useRef, useState } from "react";
import LocationPicker from "./LocationPicker";
import ImageUploader from "./ImageUploader";
import TagPicker from "./TagPicker";
import { SHOP_KINDS } from "../../lib/config";
import type { Address } from "../../lib/geo";
import type { TagRef } from "../../lib/types";
import { instagramHandle, safeHttpUrl } from "../../lib/url";

export type ShopValues = {
  name: string;
  kind: string;
  owner_name: string;
  phone: string;
  whatsapp: string;
  email: string;
  tagline: string;
  description: string;
  hours: string;
  established_year: string;
  website: string;
  instagram: string;
  address_line: string;
  landmark: string;
  locality: string;
  city: string;
  district: string;
  state: string;
  postal_code: string;
  country: string;
  country_code: string;
  lat: number | null;
  lng: number | null;
  photos: string[];
  tags: TagRef[];
};

export const emptyShop = (): ShopValues => ({
  name: "", kind: "shop", owner_name: "", phone: "", whatsapp: "", email: "", tagline: "", description: "",
  hours: "", established_year: "", website: "", instagram: "", address_line: "", landmark: "", locality: "",
  city: "", district: "", state: "", postal_code: "", country: "India", country_code: "IN", lat: null, lng: null,
  photos: [], tags: [],
});

export function shopToValues(s: Record<string, unknown>, tags: TagRef[]): ShopValues {
  const v = emptyShop();
  for (const k of Object.keys(v) as (keyof ShopValues)[]) {
    if (k === "tags") continue;
    const x = s[k];
    if (x != null) (v as Record<string, unknown>)[k] = typeof v[k] === "string" ? String(x) : x;
  }
  v.tags = tags;
  return v;
}

export function valuesToPayload(v: ShopValues) {
  const { tags, ...rest } = v;
  return {
    ...rest,
    website: safeHttpUrl(rest.website) ?? "",
    instagram: instagramHandle(rest.instagram) ?? "",
    whatsapp: rest.whatsapp || rest.phone,
    tag_ids: tags.map((t) => t.id),
  };
}

export function Section({ n, title, children, note }: { n: number; title: string; children: React.ReactNode; note?: string }) {
  return (
    <section className="card p-5 sm:p-6">
      <h2 className="flex items-center gap-3 text-xl">
        <span className="grid h-8 w-8 place-items-center rounded-full bg-brand-700 font-sans text-sm font-bold text-white">{n}</span>
        {title}
      </h2>
      {note && <p className="mt-2 rounded-lg bg-zari-100 px-3 py-2 text-xs text-zari-700">{note}</p>}
      <div className="mt-5 space-y-4">{children}</div>
    </section>
  );
}

const HOURS = ["Mon–Sat 10 AM – 9 PM", "All days 9 AM – 9 PM", "Mon–Sun 10 AM – 8:30 PM, Tue closed", "By appointment"];
const MAIN_KINDS = ["shop", "weaver", "cooperative", "wholesaler"];
const KIND_HELP: Record<string, string> = {
  shop: "I sell sarees in a shop",
  weaver: "I weave sarees on a loom",
  cooperative: "Weavers' society",
  wholesaler: "I sell in bulk to shops",
};

type Props = {
  initial: ShopValues;
  maxPhotos: number;
  submitLabel: string;
  onSubmit: (v: ShopValues) => Promise<void>;
  /** Approved shops: name, type and location changes need admin review. */
  liveShop?: boolean;
};

const STEPS = ["Your shop", "Location", "Photos", "Finish"];

export default function ShopForm({ initial, maxPhotos, submitLabel, onSubmit, liveShop }: Props) {
  const [v, setV] = useState<ShopValues>(initial);
  const [sameWa, setSameWa] = useState(!initial.whatsapp || initial.whatsapp === initial.phone);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [step, setStep] = useState(0);
  const [showAddr, setShowAddr] = useState(false);
  const [moreKinds, setMoreKinds] = useState(!MAIN_KINDS.includes(initial.kind));
  const top = useRef<HTMLDivElement>(null);
  const set = <K extends keyof ShopValues>(k: K, val: ShopValues[K]) => setV((p) => ({ ...p, [k]: val }));
  const wizard = !liveShop;

  function fillAddress(a: Address) {
    setV((p) => ({
      ...p,
      address_line: p.address_line || a.address_line || "",
      locality: a.locality ?? p.locality,
      city: a.city ?? p.city,
      district: a.district ?? p.district,
      state: a.state ?? p.state,
      country: a.country ?? p.country,
      country_code: a.country_code ?? p.country_code,
      postal_code: a.postal_code ?? p.postal_code,
    }));
  }

  function check(i: number): string | null {
    if (i === 0) {
      if (v.name.trim().length < 2) return "Please type your shop name.";
      if (!/^\+?[0-9 ()-]{6,20}$/.test(v.phone.trim())) return "Please type your phone number (numbers only).";
    }
    if (i === 1) {
      if (v.lat == null || v.lng == null) return "Please move the map so the red pin is on your shop, or tap “Use my location”.";
      if (!v.city.trim()) return "Please type your city or town.";
    }
    return null;
  }

  function go(to: number) {
    setErr(null);
    setStep(to);
    requestAnimationFrame(() => top.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }
  function next() {
    const m = check(step);
    if (m) return setErr(m);
    go(step + 1);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (wizard && step < STEPS.length - 1) return next(); // Enter key moves forward instead of submitting early
    for (let i = 0; i < 2; i++) {
      const m = check(i);
      if (m) {
        setErr(m);
        if (wizard) setStep(i);
        return;
      }
    }
    setErr(null);
    setBusy(true);
    try {
      await onSubmit({ ...v, whatsapp: sameWa ? v.phone : v.whatsapp });
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  const show = (i: number) => !wizard || step === i;
  const shownKinds = moreKinds ? SHOP_KINDS : SHOP_KINDS.filter((k) => MAIN_KINDS.includes(k.value));

  return (
    <form onSubmit={submit} className="space-y-5" noValidate>
      <div ref={top} className="scroll-mt-20" />
      {wizard && (
        <nav aria-label="Progress" className="card p-4">
          <p className="text-sm font-semibold text-green-800">Step {step + 1} of {STEPS.length}: {STEPS[step]}</p>
          <div className="mt-2 flex gap-1.5" role="presentation">
            {STEPS.map((_, i) => (
              <span key={i} className={`h-2 flex-1 rounded-full ${i <= step ? "bg-green-600" : "bg-sand"}`} />
            ))}
          </div>
        </nav>
      )}

      {show(0) && (
        <section className="card space-y-5 p-5 sm:p-6">
          <h2 className="text-xl">Tell us about your shop</h2>
          {liveShop && <p className="rounded-lg bg-zari-100 px-3 py-2 text-xs text-zari-700">Changing the shop name or type sends it to our team for a quick check. Everything else updates instantly.</p>}
          <div>
            <label className="label" htmlFor="f-name">Shop name *</label>
            <input id="f-name" className="input !py-3 text-base" required minLength={2} maxLength={120} value={v.name} onChange={(e) => set("name", e.target.value)} placeholder="e.g. Sri Lakshmi Silk House" autoComplete="organization" />
          </div>
          <fieldset>
            <legend className="label">What do you do? *</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {shownKinds.map((k) => (
                <label key={k.value} className={`cursor-pointer rounded-xl border px-4 py-3 text-sm ${v.kind === k.value ? "border-green-600 bg-green-50 font-semibold" : "border-line bg-white"}`}>
                  <input type="radio" name="kind" value={k.value} checked={v.kind === k.value} onChange={() => set("kind", k.value)} className="sr-only" />
                  <span className="block text-base">{k.label}</span>
                  {KIND_HELP[k.value] && <span className="block text-xs font-normal text-muted">{KIND_HELP[k.value]}</span>}
                </label>
              ))}
            </div>
            {!moreKinds && <button type="button" className="mt-2 text-sm font-semibold text-green-700 underline" onClick={() => setMoreKinds(true)}>Something else? Show more</button>}
          </fieldset>
          <div>
            <label className="label" htmlFor="f-phone">Phone number customers can call *</label>
            <input id="f-phone" className="input !py-3 text-base" required inputMode="tel" autoComplete="tel" value={v.phone} onChange={(e) => set("phone", e.target.value)} placeholder="98480 12345" />
            <label className="mt-2 flex items-center gap-2 text-sm">
              <input type="checkbox" className="h-4 w-4" checked={sameWa} onChange={(e) => setSameWa(e.target.checked)} /> This number is also on WhatsApp
            </label>
            {!sameWa && (
              <div className="mt-3">
                <label className="label" htmlFor="f-wa">WhatsApp number</label>
                <input id="f-wa" className="input !py-3 text-base" inputMode="tel" value={v.whatsapp} onChange={(e) => set("whatsapp", e.target.value)} />
              </div>
            )}
          </div>
        </section>
      )}

      {show(1) && (
        <section className="card space-y-4 p-5 sm:p-6">
          <h2 className="text-xl">Where is your shop?</h2>
          <p className="text-sm text-muted">{liveShop ? "Small pin corrections (under 300 m) apply instantly. Bigger moves are checked by our team first." : "Tap “Use my location” if you are at the shop, or move the map until the red pin is on your shop door. Customers use this for directions."}</p>
          <LocationPicker
            value={v.lat != null && v.lng != null ? { lat: v.lat, lng: v.lng } : null}
            onChange={(p) => setV((x) => ({ ...x, lat: p.lat, lng: p.lng }))}
            onAddress={fillAddress}
          />
          {v.city && !showAddr && (
            <p className="rounded-xl bg-green-50 px-3 py-2 text-sm text-green-800">
              📍 {[v.locality, v.city, v.state].filter(Boolean).join(", ")}{" "}
              <button type="button" className="ml-1 font-semibold underline" onClick={() => setShowAddr(true)}>Change</button>
            </p>
          )}
          {(showAddr || !v.city) && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="label" htmlFor="f-addr">Shop number, street</label>
                <input id="f-addr" className="input !py-3 text-base" maxLength={300} value={v.address_line} onChange={(e) => set("address_line", e.target.value)} />
              </div>
              <div>
                <label className="label" htmlFor="f-loc">Area</label>
                <input id="f-loc" className="input !py-3 text-base" maxLength={120} value={v.locality} onChange={(e) => set("locality", e.target.value)} />
              </div>
              <div>
                <label className="label" htmlFor="f-city">City / town / village *</label>
                <input id="f-city" className="input !py-3 text-base" required maxLength={120} value={v.city} onChange={(e) => set("city", e.target.value)} />
              </div>
              <div>
                <label className="label" htmlFor="f-state">State</label>
                <input id="f-state" className="input !py-3 text-base" maxLength={120} value={v.state} onChange={(e) => set("state", e.target.value)} />
              </div>
              <div>
                <label className="label" htmlFor="f-pin">PIN code</label>
                <input id="f-pin" className="input !py-3 text-base" inputMode="numeric" maxLength={20} value={v.postal_code} onChange={(e) => set("postal_code", e.target.value)} />
              </div>
            </div>
          )}
          <div>
            <label className="label" htmlFor="f-land">Landmark (helps customers find you)</label>
            <input id="f-land" className="input !py-3 text-base" maxLength={160} value={v.landmark} onChange={(e) => set("landmark", e.target.value)} placeholder="Opp. bus stand" />
          </div>
        </section>
      )}

      {show(2) && (
        <section className="card space-y-5 p-5 sm:p-6">
          <h2 className="text-xl">Show your shop</h2>
          <ImageUploader
            label="Shop photos"
            hint="Add the front of your shop first, then your best sarees. Photos make customers trust you. Take them with your phone, we make them small automatically."
            value={v.photos}
            onChange={(p) => set("photos", p)}
            max={maxPhotos}
            folder="shops"
          />
          <TagPicker
            label="What do you sell?"
            hint="Tap the ones that fit, like Pure Pattu or Banarasi. Customers search by these."
            value={v.tags}
            onChange={(t) => set("tags", t)}
            max={20}
          />
        </section>
      )}

      {show(3) && (
        <section className="card space-y-4 p-5 sm:p-6">
          <h2 className="text-xl">{wizard ? "Almost done" : "More details"} <span className="text-sm font-normal text-muted">(all optional)</span></h2>
          <div>
            <label className="label" htmlFor="f-tagline">One line about your shop</label>
            <input id="f-tagline" className="input !py-3 text-base" maxLength={160} value={v.tagline} onChange={(e) => set("tagline", e.target.value)} placeholder="Pure pattu sarees direct from our looms since 1985" />
          </div>
          <div>
            <label className="label" htmlFor="f-hours">Shop timings</label>
            <input id="f-hours" className="input !py-3 text-base" list="hours-presets" maxLength={200} value={v.hours} onChange={(e) => set("hours", e.target.value)} placeholder="Mon–Sat 10 AM – 9 PM" />
            <datalist id="hours-presets">{HOURS.map((h) => <option key={h} value={h} />)}</datalist>
          </div>
          <div>
            <label className="label" htmlFor="f-year">Doing this business since <span className="font-normal text-muted">(optional)</span></label>
            <select id="f-year" className="input !py-3 text-base" value={v.established_year} onChange={(e) => set("established_year", e.target.value)}>
              <option value="">Skip</option>
              {Array.from({ length: new Date().getFullYear() - 1799 }, (_, i) => new Date().getFullYear() - i).map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
            <p className="mt-1 text-xs text-muted">Shown on your shop page as "Since {v.established_year || "1985"}" — buyers trust older shops.</p>
          </div>
          <div>
            <label className="label" htmlFor="f-desc">Tell customers more</label>
            <textarea id="f-desc" className="input min-h-24 text-base" maxLength={3000} value={v.description} onChange={(e) => set("description", e.target.value)} placeholder="What you sell, price range, wholesale or retail, custom orders…" />
          </div>
          <details className="rounded-xl border border-line px-4 py-3">
            <summary className="cursor-pointer text-sm font-semibold text-green-800">Add owner name, email, website, Instagram</summary>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="f-owner">Owner name</label>
                <input id="f-owner" className="input" maxLength={120} value={v.owner_name} onChange={(e) => set("owner_name", e.target.value)} />
              </div>
              <div>
                <label className="label" htmlFor="f-email">Email</label>
                <input id="f-email" type="email" className="input" maxLength={160} value={v.email} onChange={(e) => set("email", e.target.value)} />
              </div>
              <div>
                <label className="label" htmlFor="f-web">Website</label>
                <input id="f-web" className="input" maxLength={300} value={v.website} onChange={(e) => set("website", e.target.value)} placeholder="www.yourshop.in" />
              </div>
              <div>
                <label className="label" htmlFor="f-ig">Instagram</label>
                <input id="f-ig" className="input" maxLength={120} value={v.instagram} onChange={(e) => set("instagram", e.target.value)} placeholder="@yourshop" />
              </div>
            </div>
          </details>
          {wizard && <p className="rounded-xl bg-green-50 px-3 py-2 text-sm text-green-800">After you submit, our team checks your shop (usually within a day). Then it appears on the map for customers.</p>}
        </section>
      )}

      {err && <p className="rounded-xl bg-brand-50 p-3 text-sm font-medium text-brand-800" role="alert">{err}</p>}

      <div className="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] md:bottom-0 z-10 -mx-3 flex gap-3 border-t border-line bg-cream/95 px-3 py-3 backdrop-blur min-[380px]:-mx-4 min-[380px]:px-4 sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0">
        {wizard && step > 0 && (
          <button type="button" className="btn-outline !px-5 !py-3 text-base" onClick={() => go(step - 1)}>Back</button>
        )}
        {wizard && step < STEPS.length - 1 ? (
          <button type="button" className="btn-primary flex-1 !py-3 text-base sm:flex-none sm:px-10" onClick={next}>Next</button>
        ) : (
          <button type="submit" className="btn-primary flex-1 !py-3 text-base sm:flex-none sm:px-10" disabled={busy}>
            {busy ? "Saving…" : submitLabel}
          </button>
        )}
      </div>
    </form>
  );
}
