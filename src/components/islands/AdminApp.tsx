import { useCallback, useEffect, useMemo, useState } from "react";
import MiniMap from "./MiniMap";
import ShopForm, { emptyShop, shopToValues, valuesToPayload } from "./ShopForm";
import { flushNotifications } from "../../lib/checkout";
import { rpc, supabase } from "../../lib/supabase";
import { loadMe, requireSession } from "../../lib/session";
import { TAG_CATEGORIES, categoryLabel, kindLabel } from "../../lib/config";
import { budgetLabel, dateIN, mediaUrl, paise, telLink, timeAgo } from "../../lib/format";
import { uploadPhoto } from "../../lib/image";
import { safeHttpUrl } from "../../lib/url";
import type { Me, Plan, RequestDetail, TagRef } from "../../lib/types";

type Tab = "overview" | "pending" | "changes" | "shops" | "add" | "reports" | "requests" | "reviews" | "tags" | "plans" | "payments" | "team" | "ads" | "notify";
type Overview = Record<string, number>;
type ShopRow = {
  id: string; slug: string; name: string; kind: string; status: string; city: string; state: string | null; country: string;
  phone: string; owner_email: string | null; owner_name: string | null; cover: string | null; submitted_at: string;
  approved_at: string | null; has_changes: boolean; rating_avg: number; rating_count: number; plan: string; products: number;
};

const call = <T,>(fn: string, args: Record<string, unknown> = {}) => rpc<T>(supabase(), fn, args);

export default function AdminApp() {
  const [me, setMe] = useState<Me | null | "denied">(null);
  const [tab, setTab] = useState<Tab>("overview");
  const [ov, setOv] = useState<Overview | null>(null);
  const [openShop, setOpenShop] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const flash = (m: string) => {
    setToast(m);
    setTimeout(() => setToast(null), 3000);
  };
  const refreshOv = useCallback(() => call<Overview>("admin_overview").then(setOv).catch(() => {}), []);

  useEffect(() => {
    requireSession().then(async (s) => {
      if (!s) return;
      const m = await loadMe(true);
      if (!m?.is_admin) return setMe("denied");
      setMe(m);
      const t = new URLSearchParams(location.search).get("tab") as Tab | null;
      if (t) setTab(t);
      refreshOv();
    });
  }, [refreshOv]);

  const go = (t: Tab) => {
    setTab(t);
    history.replaceState(null, "", `/admin?tab=${t}`);
  };

  if (me === null) return <div className="h-40 animate-pulse rounded-2xl bg-sand" />;
  if (me === "denied")
    return (
      <div className="card mx-auto max-w-md p-8 text-center">
        <h1 className="text-2xl">Admins only</h1>
        <p className="mt-2 text-sm text-muted">This account doesn't have admin access. Sign in with the admin Google account.</p>
      </div>
    );

  const nav: [Tab, string, number?][] = [
    ["overview", "Overview"],
    ["pending", "Approvals", ov?.pending],
    ["changes", "Change requests", ov?.changes],
    ["shops", "All shops"],
    ["add", "+ Add a shop"],
    ["reports", "Reports & claims", ov?.open_reports],
    ["requests", "Custom requests", ov?.open_requests],
    ["reviews", "Reviews"],
    ["tags", "Tags"],
    ["plans", "Plans"],
    ["payments", "Payments"],
    ["team", "Team"],
    ["ads", "Advertisement"],
    ["notify", "Notifications"],
  ];

  return (
    <div className="grid gap-6 lg:grid-cols-[220px_1fr]">
      <nav className="flex flex-wrap gap-1 lg:flex-col lg:flex-nowrap" aria-label="Admin sections">
        {nav.map(([t, l, n]) => (
          <button key={t} onClick={() => go(t)} className={`flex shrink-0 items-center justify-between gap-3 rounded-xl px-3 py-2 text-left text-sm font-medium ${tab === t ? "bg-brand-700 text-white" : "hover:bg-sand"}`}>
            {l}
            {!!n && <span className={`rounded-full px-2 text-xs ${tab === t ? "bg-white/20" : "bg-zari-300 text-ink"}`}>{n}</span>}
          </button>
        ))}
      </nav>
      <div className="min-w-0">
        {tab === "overview" && <OverviewPanel ov={ov} go={go} />}
        {tab === "pending" && <ShopList key="p" status="pending" onOpen={setOpenShop} />}
        {tab === "changes" && <ShopList key="c" changes onOpen={setOpenShop} />}
        {tab === "shops" && <ShopList key="a" onOpen={setOpenShop} filterable />}
        {tab === "requests" && <RequestsPanel flash={flash} />}
        {tab === "notify" && <NotifyPanel flash={flash} />}
        {tab === "add" && <AddShopPanel onCreated={(id, m) => { flash(m); refreshOv(); setOpenShop(id); go("shops"); }} />}
        {tab === "reports" && <ReportsPanel flash={flash} onOpen={setOpenShop} onChanged={refreshOv} />}
        {tab === "reviews" && <ReviewsPanel flash={flash} />}
        {tab === "tags" && <TagsPanel flash={flash} />}
        {tab === "plans" && <PlansPanel flash={flash} />}
        {tab === "payments" && <PaymentsPanel />}
        {tab === "team" && <TeamPanel flash={flash} />}
        {tab === "ads" && <AdsPanel flash={flash} />}
      </div>
      {openShop && (
        <ShopDrawer
          id={openShop}
          onClose={() => setOpenShop(null)}
          onChanged={(m) => {
            flash(m);
            refreshOv();
            window.dispatchEvent(new Event("admin:reload"));
          }}
        />
      )}
      {toast && <div className="fixed bottom-24 left-1/2 z-[80] md:bottom-5 -translate-x-1/2 rounded-full bg-ink px-4 py-2 text-sm text-white shadow-lg" role="status">{toast}</div>}
    </div>
  );
}

function OverviewPanel({ ov, go }: { ov: Overview | null; go: (t: Tab) => void }) {
  if (!ov) return <div className="h-40 animate-pulse rounded-2xl bg-sand" />;
  const cards: [string, string | number, Tab?][] = [
    ["Waiting for approval", ov.pending, "pending"],
    ["Change requests", ov.changes, "changes"],
    ["Live shops", ov.approved, "shops"],
    ["Paid shops", ov.paid_shops, "payments"],
    ["Revenue (30 days)", paise(ov.revenue_30d_paise), "payments"],
    ["Revenue (all time)", paise(ov.revenue_total_paise), "payments"],
    ["Sarees listed", ov.products],
    ["Reviews", ov.reviews, "reviews"],
    ["Users", ov.users, "team"],
    ["Leads sent (30 days)", ov.leads_30d],
    ["Open reports & claims", ov.open_reports, "reports"],
    ["Listed by us, not yet claimed", ov.unclaimed, "shops"],
    ["Open custom requests", ov.open_requests, "requests"],
    ["Requests (30 days)", ov.requests_30d, "requests"],
    ["Seller replies (30 days)", ov.responses_30d, "requests"],
    ["Buyers on paid passes", ov.paid_buyers, "payments"],
    ["Rejected", ov.rejected, "shops"],
    ["Suspended", ov.suspended, "shops"],
  ];
  return (
    <div>
      <h1 className="text-3xl">Admin overview</h1>
      <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
        {cards.map(([l, v, t]) => (
          <button key={l} disabled={!t} onClick={() => t && go(t)} className="card p-4 text-left enabled:hover:border-brand-200">
            <p className="font-display text-3xl text-brand-800">{v}</p>
            <p className="text-xs text-muted">{l}</p>
          </button>
        ))}
      </div>
    </div>
  );
}

function useReload(fn: () => void) {
  useEffect(() => {
    window.addEventListener("admin:reload", fn);
    return () => window.removeEventListener("admin:reload", fn);
  }, [fn]);
}

function ShopList({ status, changes, filterable, onOpen }: { status?: string; changes?: boolean; filterable?: boolean; onOpen: (id: string) => void }) {
  const [st, setSt] = useState(status ?? "");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(0);
  const [res, setRes] = useState<{ total: number; items: ShopRow[] } | null>(null);
  const load = useCallback(() => {
    call<{ total: number; items: ShopRow[] }>("admin_shops", { p_status: st || null, p_q: q || null, p_changes: !!changes, p_limit: 30, p_offset: page * 30 }).then(setRes);
  }, [st, q, changes, page]);
  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [load]);
  useReload(load);

  return (
    <div>
      <h1 className="text-2xl">{changes ? "Change requests" : status === "pending" ? "Waiting for approval" : "All shops"}</h1>
      {filterable && (
        <div className="mt-3 flex flex-wrap gap-2">
          <input className="input max-w-xs" placeholder="Name, city, phone or email" value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} />
          <select className="input !w-auto" value={st} onChange={(e) => { setSt(e.target.value); setPage(0); }}>
            <option value="">All statuses</option>
            {["pending", "approved", "rejected", "suspended"].map((x) => <option key={x}>{x}</option>)}
          </select>
        </div>
      )}
      {!res ? <div className="mt-4 h-32 animate-pulse rounded-2xl bg-sand" /> : res.items.length === 0 ? (
        <p className="card mt-4 p-8 text-center text-muted">Nothing here. 🎉</p>
      ) : (
        <ul className="mt-4 space-y-2">
          {res.items.map((s) => (
            <li key={s.id}>
              <button onClick={() => onOpen(s.id)} className="card flex w-full items-center gap-3 p-3 text-left hover:border-brand-200">
                <span className="h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-sand">{s.cover && <img src={mediaUrl(s.cover, "thumb")!} alt="" className="h-full w-full object-cover" />}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{s.name}</span>
                  <span className="block truncate text-xs text-muted">{kindLabel(s.kind)} · {[s.city, s.state, s.country].filter(Boolean).join(", ")} · {s.owner_email}</span>
                  <span className="block text-xs text-muted">Submitted {dateIN(s.submitted_at)} · {s.products} sarees · plan {s.plan}</span>
                </span>
                <span className="flex shrink-0 flex-col items-end gap-1">
                  <StatusBadge status={s.status} />
                  {s.has_changes && <span className="badge bg-zari-100 text-zari-700">changes</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {res && res.total > 30 && (
        <div className="mt-4 flex items-center justify-center gap-2 text-sm">
          <button className="btn-outline" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>←</button>
          <span>Page {page + 1} of {Math.ceil(res.total / 30)}</span>
          <button className="btn-outline" disabled={(page + 1) * 30 >= res.total} onClick={() => setPage((p) => p + 1)}>→</button>
        </div>
      )}
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const c: Record<string, string> = { pending: "bg-zari-100 text-zari-700", approved: "bg-leaf-50 text-leaf", rejected: "bg-brand-50 text-brand-800", suspended: "bg-ink text-white" };
  return <span className={`badge ${c[status] ?? "bg-sand"}`}>{status}</span>;
}

type AdminShop = {
  shop: Record<string, unknown> & { id: string; slug: string; name: string; kind: string; status: string; lat: number; lng: number; phone: string; whatsapp: string | null; photos: string[]; pending_changes: Record<string, unknown> | null; review_note: string | null; description: string | null; city: string; submitted_at: string; updated_at: string };
  tags: TagRef[];
  plan: Plan;
  plan_ends_at: string | null;
  usage: { products: number; max_products: number; max_photos: number };
  owner: { id: string; email: string; full_name: string | null; phone: string | null; created_at: string; other_shops: number } | null;
  products: { id: string; title: string; images: string[]; price_inr: number | null; active: boolean }[];
};

function ShopDrawer({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: (m: string) => void }) {
  const [d, setD] = useState<AdminShop | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [edit, setEdit] = useState(false);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [grant, setGrant] = useState({ plan: "pro", days: 30, amount: 0, note: "" });
  const [owner, setOwner] = useState("");

  const load = useCallback(() => call<AdminShop>("admin_shop", { p_shop: id }).then((x) => { setD(x); setNote(x.shop.review_note ?? ""); }), [id]);
  useEffect(() => {
    load();
    call<Plan[]>("admin_plans").then(setPlans);
  }, [load]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);

  async function act(fn: string, args: Record<string, unknown>, msg: string) {
    setBusy(true);
    setErr(null);
    try {
      await call(fn, args);
      flushNotifications();
      onChanged(msg);
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  }

  const s = d?.shop;
  return (
    <div className="fixed inset-0 z-[70] flex justify-end bg-black/40" onClick={onClose} role="dialog" aria-modal="true" aria-label="Shop details">
      <div className="h-full w-full max-w-2xl overflow-y-auto bg-cream p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <div>
            {s && <StatusBadge status={s.status} />}
            <h2 className="mt-1 text-2xl">{s?.name ?? "Loading…"}</h2>
            {s && <p className="text-sm text-muted">{kindLabel(s.kind)} · submitted {dateIN(s.submitted_at)}</p>}
          </div>
          <button className="btn-ghost" onClick={onClose} aria-label="Close">✕</button>
        </div>
        {!d || !s ? <div className="mt-6 h-64 animate-pulse rounded-2xl bg-sand" /> : edit ? (
          <div className="mt-4">
            <button className="btn-ghost mb-3" onClick={() => setEdit(false)}>← Back</button>
            <ShopForm initial={shopToValues(s, d.tags)} maxPhotos={20} submitLabel="Save as admin" onSubmit={async (v) => {
              await call("admin_update_shop", { p_shop: s.id, p: valuesToPayload(v) });
              onChanged("Shop updated");
              setEdit(false);
              load();
            }} />
          </div>
        ) : (
          <div className="mt-4 space-y-5">
            {s.photos.length > 0 && (
              <div className="flex gap-2 overflow-x-auto">
                {s.photos.map((p) => <a key={p} href={mediaUrl(p)!} target="_blank" rel="noopener"><img src={mediaUrl(p, "thumb")!} alt="" className="h-28 w-28 shrink-0 rounded-xl object-cover" /></a>)}
              </div>
            )}
            <div className="h-56 overflow-hidden rounded-2xl border border-line"><MiniMap lat={s.lat} lng={s.lng} label={s.name} /></div>
            <dl className="grid grid-cols-[130px_1fr] gap-x-3 gap-y-1.5 text-sm">
              {[
                ["Phone", <a className="underline" href={telLink(s.phone)}>{s.phone}</a>],
                ["WhatsApp", s.whatsapp],
                ["Address", [s.address_line, s.landmark, s.locality, s.city, s.district, s.state, s.postal_code, s.country].filter(Boolean).join(", ")],
                ["Pin", `${s.lat}, ${s.lng}`],
                ["Hours", s.hours],
                ["Owner", d.owner ? `${d.owner.full_name ?? ""} <${d.owner.email}> · joined ${dateIN(d.owner.created_at)}${d.owner.other_shops ? ` · ${d.owner.other_shops} other shop(s)` : ""}` : "—"],
                ["Plan", `${d.plan.name}${d.plan_ends_at && d.plan.code !== "free" ? ` until ${dateIN(d.plan_ends_at)}` : ""} · ${d.usage.products}/${d.usage.max_products} sarees`],
                ["Tags", d.tags.map((t) => t.name).join(", ")],
                ["About", s.description],
              ].filter(([, v]) => v).map(([k, v]) => (
                <div key={k as string} className="contents"><dt className="text-muted">{k as string}</dt><dd className="min-w-0 break-words">{v as React.ReactNode}</dd></div>
              ))}
            </dl>
            <a className="text-sm font-semibold text-brand-700 underline" target="_blank" href={`https://www.google.com/maps/search/?api=1&query=${s.lat},${s.lng}`}>Check the pin on Google Maps ↗</a>

            {s.pending_changes && (
              <div className="rounded-2xl border border-zari-300 bg-zari-100 p-4 text-sm">
                <p className="font-semibold">Requested changes</p>
                <ul className="mt-1 space-y-0.5">
                  {Object.entries(s.pending_changes).map(([k, v]) => <li key={k}><span className="text-muted">{k}:</span> {String(s[k] ?? "—")} → <strong>{String(v)}</strong></li>)}
                </ul>
                {"lat" in s.pending_changes && (
                  <a className="underline" target="_blank" href={`https://www.google.com/maps/search/?api=1&query=${s.pending_changes.lat},${s.pending_changes.lng}`}>See new pin ↗</a>
                )}
                <div className="mt-3 flex gap-2">
                  <button className="btn-primary !py-1.5" disabled={busy} onClick={() => act("admin_review_changes", { p_shop: s.id, p_approve: true, p_note: null }, "Changes approved")}>Approve changes</button>
                  <button className="btn-outline !py-1.5" disabled={busy} onClick={() => act("admin_review_changes", { p_shop: s.id, p_approve: false, p_note: note || null }, "Changes declined")}>Decline</button>
                </div>
              </div>
            )}

            <div className="card space-y-3 p-4">
              <label className="label" htmlFor="adm-note">Message to seller (required to reject or suspend)</label>
              <textarea id="adm-note" className="input min-h-16" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Please add a photo of the shop front and fix the pin." />
              <div className="flex flex-wrap gap-2">
                {s.status !== "approved" && <button className="btn-primary" disabled={busy} onClick={() => act("admin_set_shop_status", { p_shop: s.id, p_status: "approved", p_note: note || null }, "Approved — now live on the map")}>✓ Approve</button>}
                {s.status !== "rejected" && s.status !== "approved" && <button className="btn-outline" disabled={busy} onClick={() => act("admin_set_shop_status", { p_shop: s.id, p_status: "rejected", p_note: note }, "Sent back to seller")}>Reject with note</button>}
                {s.status === "approved" && <button className="btn-outline" disabled={busy} onClick={() => act("admin_set_shop_status", { p_shop: s.id, p_status: "suspended", p_note: note }, "Suspended")}>Suspend</button>}
                <button className="btn-ghost" onClick={() => setEdit(true)}>Edit details</button>
                {s.status === "approved" && <a className="btn-ghost" target="_blank" href={`/shops/${s.slug}?fresh=1`}>Public page ↗</a>}
              </div>
              {err && <p className="text-sm text-brand-700">{err}</p>}
            </div>

            <div className="card space-y-2 p-4 text-sm">
              <p className="font-semibold">Record an offline payment / grant a plan</p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <select className="input" value={grant.plan} onChange={(e) => { const p = plans.find((x) => x.code === e.target.value); setGrant((g) => ({ ...g, plan: e.target.value, days: p?.duration_days ?? g.days, amount: p?.price_inr ?? 0 })); }}>
                  {plans.filter((p) => p.code !== "free" && (p.audience ?? "seller") === "seller").map((p) => <option key={p.code} value={p.code}>{p.name}</option>)}
                </select>
                <input className="input" inputMode="numeric" value={grant.days} onChange={(e) => setGrant((g) => ({ ...g, days: Number(e.target.value) || 0 }))} aria-label="Days" />
                <input className="input" inputMode="numeric" value={grant.amount} onChange={(e) => setGrant((g) => ({ ...g, amount: Number(e.target.value) || 0 }))} aria-label="Amount received (₹)" />
                <input className="input" value={grant.note} onChange={(e) => setGrant((g) => ({ ...g, note: e.target.value }))} placeholder="UPI ref / note" />
              </div>
              <p className="text-xs text-muted">Plan · days · amount received in ₹ (0 for complimentary) · reference</p>
              <button className="btn-outline" disabled={busy} onClick={() => act("admin_grant_plan", { p_shop: s.id, p_plan: grant.plan, p_days: grant.days, p_amount_inr: grant.amount, p_note: grant.note || null }, "Plan granted")}>Grant plan</button>
            </div>

            <div className="card space-y-2 p-4 text-sm">
              <p className="font-semibold">Hand over to the real owner</p>
              <p className="text-xs text-muted">Call the shop's number first to verify. If they haven't signed in yet, the shop moves to them the first time they sign in with this Google email.</p>
              <div className="flex flex-col gap-2 sm:flex-row">
                <input className="input" type="email" placeholder="owner@gmail.com" value={owner} onChange={(e) => setOwner(e.target.value)} aria-label="Owner's Google email" />
                <button className="btn-outline shrink-0" disabled={busy || !owner} onClick={() => act("admin_transfer_shop", { p_shop: s.id, p_email: owner }, "Ownership updated")}>Transfer</button>
              </div>
            </div>

            <GoogleReviewsImport shopId={s.id} onChanged={onChanged} />

            {d.products.length > 0 && (
              <div>
                <p className="text-sm font-semibold">Sarees ({d.products.length})</p>
                <div className="mt-2 grid grid-cols-4 gap-2 sm:grid-cols-6">
                  {d.products.slice(0, 18).map((p) => <img key={p.id} title={p.title} src={mediaUrl(p.images[0], "thumb")!} alt={p.title} className={`aspect-[3/4] w-full rounded-lg object-cover ${p.active ? "" : "opacity-40"}`} />)}
                </div>
              </div>
            )}
            <button className="text-xs text-brand-700 underline" onClick={() => confirm("Delete this shop and all its sarees permanently?") && act("admin_delete_shop", { p_shop: s.id }, "Shop deleted").then(onClose)}>
              Delete shop permanently
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

type GRow = { author: string; rating: number; comment: string; date: string };

function parseGoogleLines(text: string): { rows: GRow[]; bad: number } {
  const rows: GRow[] = [];
  let bad = 0;
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    const [author, rating, comment, date] = line.split("|").map((x) => x.trim());
    const r = Number(rating);
    if (!author || author.length < 2 || !(r >= 1 && r <= 5) || (date && Number.isNaN(Date.parse(date)))) { bad++; continue; }
    rows.push({ author, rating: Math.round(r), comment: comment ?? "", date: date ?? "" });
  }
  return { rows, bad };
}

function GoogleReviewsImport({ shopId, onChanged }: { shopId: string; onChanged: (m: string) => void }) {
  const [list, setList] = useState<{ id: string; author: string; rating: number; comment: string | null; created_at: string }[]>([]);
  const [one, setOne] = useState({ author: "", rating: 5, comment: "", date: "" });
  const [bulk, setBulk] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const load = useCallback(() => call<typeof list>("admin_shop_google_reviews", { p_shop: shopId }).then(setList).catch(() => setList([])), [shopId]);
  useEffect(() => { load(); }, [load]);
  const parsed = parseGoogleLines(bulk);

  async function send(rows: GRow[]) {
    setBusy(true);
    setMsg(null);
    try {
      const r = await call<{ imported: number; skipped: number }>("admin_import_reviews", { p_shop: shopId, p_items: rows });
      setMsg(`${r.imported} added${r.skipped ? `, ${r.skipped} skipped (duplicate or invalid)` : ""}.`);
      onChanged(`${r.imported} Google review(s) added`);
      setBulk("");
      setOne({ author: "", rating: 5, comment: "", date: "" });
      load();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Could not import.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card space-y-3 p-4 text-sm">
      <div>
        <p className="font-semibold">Google reviews for this shop</p>
        <p className="text-xs text-muted">Copy the shop's reviews from its Google Maps page and add them here. They show on the shop page with a "Google" label and count towards the rating. Sellers are not notified.</p>
      </div>
      <div className="grid gap-2 sm:grid-cols-[1fr_90px_140px]">
        <input className="input" placeholder="Reviewer name" maxLength={80} value={one.author} onChange={(e) => setOne({ ...one, author: e.target.value })} aria-label="Reviewer name" />
        <select className="input" value={one.rating} onChange={(e) => setOne({ ...one, rating: Number(e.target.value) })} aria-label="Stars">
          {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} ★</option>)}
        </select>
        <input className="input" type="date" value={one.date} onChange={(e) => setOne({ ...one, date: e.target.value })} aria-label="Review date (optional)" />
        <textarea className="input min-h-16 sm:col-span-3" maxLength={1000} placeholder="Review text (optional)" value={one.comment} onChange={(e) => setOne({ ...one, comment: e.target.value })} />
      </div>
      <button className="btn-outline" disabled={busy || one.author.trim().length < 2} onClick={() => send([one])}>Add this review</button>

      <details className="rounded-xl border border-line px-3 py-2">
        <summary className="cursor-pointer font-semibold">Paste many at once</summary>
        <p className="mt-2 text-xs text-muted">One review per line: <code>Name | stars | review text | date (optional, YYYY-MM-DD)</code></p>
        <textarea className="input mt-2 min-h-32 font-mono text-xs" value={bulk} onChange={(e) => setBulk(e.target.value)}
          placeholder={"Lakshmi R | 5 | Beautiful pattu collection, fair prices | 2025-11-02\nRavi Kumar | 4 | Good service"} />
        <div className="mt-2 flex items-center gap-3">
          <button className="btn-primary !py-1.5" disabled={busy || parsed.rows.length === 0} onClick={() => send(parsed.rows)}>Import {parsed.rows.length || ""} review(s)</button>
          {parsed.bad > 0 && <span className="text-xs text-brand-700">{parsed.bad} line(s) can't be read and will be ignored</span>}
        </div>
      </details>
      {msg && <p className="text-sm text-brand-700">{msg}</p>}

      {list.length > 0 && (
        <div>
          <p className="font-semibold">Imported ({list.length})</p>
          <ul className="mt-1 max-h-60 space-y-1 overflow-y-auto">
            {list.map((r) => (
              <li key={r.id} className="flex items-start justify-between gap-2 rounded-lg bg-sand px-3 py-2">
                <div className="min-w-0">
                  <p><strong>{r.author}</strong> <span className="text-zari-600">{"★".repeat(r.rating)}</span> <span className="text-xs text-muted">{dateIN(r.created_at)}</span></p>
                  {r.comment && <p className="line-clamp-2 text-xs text-muted">{r.comment}</p>}
                </div>
                <button className="shrink-0 text-xs text-brand-700 underline" onClick={async () => {
                  if (!confirm("Delete this imported review?")) return;
                  await call("admin_delete_imported_review", { p_review: r.id });
                  onChanged("Review deleted");
                  load();
                }}>Delete</button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

const SHEET_ALIASES: Record<string, string[]> = {
  shop: ["shop", "shop name", "shop_name", "shop slug", "slug", "phone", "shop phone", "business"],
  author: ["author", "name", "reviewer", "reviewer name", "customer", "user"],
  rating: ["rating", "stars", "star", "score"],
  comment: ["review", "comment", "text", "review text", "feedback"],
  date: ["date", "review date", "posted", "created"],
};
type SheetRow = { row: number; shop: string; author: string; rating: string; comment: string; date: string };

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let cur: string[] = [], f = "", q = false;
  const delim = (text.split("\n", 1)[0].match(/\t/g)?.length ?? 0) > (text.split("\n", 1)[0].match(/,/g)?.length ?? 0) ? "\t" : ",";
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { f += '"'; i++; }
      else if (c === '"') q = false;
      else f += c;
    } else if (c === '"') q = true;
    else if (c === delim) { cur.push(f); f = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      cur.push(f); f = "";
      if (cur.some((x) => x.trim())) rows.push(cur);
      cur = [];
    } else f += c;
  }
  cur.push(f);
  if (cur.some((x) => x.trim())) rows.push(cur);
  return rows;
}

function sheetToRows(grid: unknown[][], needShop = true): { rows: SheetRow[]; missing: string[] } {
  const head = (grid[0] ?? []).map((h) => String(h ?? "").trim().toLowerCase());
  const idx: Record<string, number> = {};
  for (const [k, names] of Object.entries(SHEET_ALIASES)) idx[k] = head.findIndex((h) => names.includes(h));
  const missing = (needShop ? ["shop", "author", "rating"] : ["author", "rating"]).filter((k) => idx[k] < 0);
  const cell = (r: unknown[], k: string) => {
    const v = idx[k] >= 0 ? r[idx[k]] : "";
    if (v instanceof Date) return v.toISOString().slice(0, 10);
    return String(v ?? "").trim();
  };
  const rows = grid.slice(1).map((r, i) => ({ row: i + 2, shop: cell(r, "shop"), author: cell(r, "author"), rating: cell(r, "rating"), comment: cell(r, "comment"), date: cell(r, "date") }))
    .filter((r) => (needShop ? r.shop : true) && (r.author || r.rating || r.comment));
  return { rows, missing };
}

function ReviewsSheetImport({ flash, onDone }: { flash: (m: string) => void; onDone: () => void }) {
  const [grid, setGrid] = useState<unknown[][] | null>(null);
  const [fileName, setFileName] = useState("");
  const [pickShop, setPickShop] = useState<{ id: string; name: string; city: string } | null>(null);
  const [shopQ, setShopQ] = useState("");
  const [shopHits, setShopHits] = useState<{ id: string; name: string; city: string }[]>([]);
  useEffect(() => {
    if (pickShop || shopQ.trim().length < 2) { setShopHits([]); return; }
    const t = setTimeout(() => call<{ items: { id: string; name: string; city: string }[] }>("admin_shops", { p_q: shopQ, p_limit: 8, p_offset: 0 }).then((r) => setShopHits(r.items)).catch(() => setShopHits([])), 250);
    return () => clearTimeout(t);
  }, [shopQ, pickShop]);
  const parsedSheet = useMemo(() => (grid ? sheetToRows(grid, !pickShop) : null), [grid, pickShop]);
  const rows = parsedSheet && parsedSheet.missing.length === 0 && parsedSheet.rows.length > 0 && parsedSheet.rows.length <= 5000 ? parsedSheet.rows : null;
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ imported: number; duplicates: number; errors: { row: number; reason: string }[] } | null>(null);

  async function pick(f: File | undefined) {
    setGrid(null); setResult(null); setProblem(null);
    if (!f) return;
    setFileName(f.name);
    try {
      let grid: unknown[][];
      if (/\.xlsx$/i.test(f.name)) {
        const { readSheet } = await import("read-excel-file/browser");
        grid = (await readSheet(f)) as unknown[][];
      } else grid = parseCsv(await f.text());
      setGrid(grid);
    } catch {
      setProblem("Could not read this file. Use .xlsx or .csv (in Google Sheets: File → Download → CSV).");
    }
  }

  async function run() {
    if (!rows) return;
    setBusy(true);
    const total = { imported: 0, duplicates: 0, errors: [] as { row: number; reason: string }[] };
    try {
      if (pickShop) {
        for (let i = 0; i < rows.length; i += 200) {
          const part = rows.slice(i, i + 200);
          const r = await call<{ imported: number; skipped: number }>("admin_import_reviews", { p_shop: pickShop.id, p_items: part });
          total.imported += r.imported; total.duplicates += r.skipped;
        }
      } else {
        for (let i = 0; i < rows.length; i += 500) {
          const r = await call<typeof total>("admin_import_reviews_bulk", { p_items: rows.slice(i, i + 500) });
          total.imported += r.imported; total.duplicates += r.duplicates; total.errors.push(...r.errors);
        }
      }
      setResult(total);
      flash(`${total.imported} review(s) imported`);
      onDone();
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "Import failed — nothing after this point was saved.");
      setResult(total);
    } finally {
      setBusy(false);
    }
  }

  function template() {
    const csv = "shop,author,rating,review,date\nsri-venkateswara-pattu-weavers,Lakshmi R,5,Beautiful pattu collection and fair prices,2025-11-02\nKasavu Handloom Store,Ravi Kumar,4,Good service,\n9876543210,Meena S,5,,2025-09-15\n";
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = "reviews-template.csv";
    a.click();
    URL.revokeObjectURL(a.href);
  }

  return (
    <details className="card mt-4 p-4 text-sm">
      <summary className="cursor-pointer font-semibold">Import Google reviews from a sheet (many shops at once)</summary>
      <p className="mt-2 text-xs text-muted">
        Upload an Excel (.xlsx) or CSV file. First row = headings: <code>shop, author, rating, review, date</code>. "shop" can be the shop's page slug, its exact name, or its phone number. Review and date are optional.
        Imported reviews are labelled "Google" and sellers are not notified.
      </p>
      <div className="mt-3 rounded-xl border border-line p-3">
        <p className="text-xs font-semibold">Upload for one shop only (optional)</p>
        {pickShop ? (
          <p className="mt-1">All rows go to <strong>{pickShop.name}</strong>{pickShop.city ? `, ${pickShop.city}` : ""} — the "shop" column is not needed. <button type="button" className="ml-1 text-xs text-brand-700 underline" onClick={() => { setPickShop(null); setShopQ(""); }}>Change</button></p>
        ) : (
          <div className="relative">
            <input className="input mt-1" placeholder="Search a shop to send every row to it — or leave empty and use the shop column" value={shopQ} onChange={(e) => setShopQ(e.target.value)} />
            {shopHits.length > 0 && (
              <ul className="card absolute inset-x-0 z-10 mt-1 max-h-56 overflow-auto p-1">
                {shopHits.map((h) => <li key={h.id}><button type="button" className="block w-full rounded-lg px-3 py-2 text-left hover:bg-sand" onClick={() => { setPickShop(h); setShopHits([]); }}>{h.name}<span className="text-xs text-muted"> · {h.city}</span></button></li>)}
              </ul>
            )}
          </div>
        )}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <input type="file" accept=".xlsx,.csv,.tsv,text/csv" onChange={(e) => pick(e.target.files?.[0])} aria-label="Reviews file" className="text-xs" />
        <a className="text-xs underline" href="/templates/SareesHub-reviews-template.xlsx" download>Download Excel template</a><button type="button" className="btn-ghost !py-1 text-xs underline" onClick={template}>CSV template</button>
      </div>
      {problem && <p className="mt-2 text-sm text-brand-700">{problem}</p>}
      {parsedSheet && parsedSheet.missing.length > 0 && <p className="mt-2 text-sm text-brand-700">Column(s) not found: {parsedSheet.missing.join(", ")}. The first row must be the headings: {pickShop ? "author, rating, review, date" : "shop, author, rating, review, date"}.</p>}
      {parsedSheet && parsedSheet.missing.length === 0 && parsedSheet.rows.length === 0 && <p className="mt-2 text-sm text-brand-700">No review rows found in this file.</p>}
      {parsedSheet && parsedSheet.rows.length > 5000 && <p className="mt-2 text-sm text-brand-700">Too many rows — split the file into parts of 5000 or fewer.</p>}
      {rows && !result && (
        <div className="mt-3">
          <p className="text-xs text-muted">{fileName}: {rows.length} review row(s) found{pickShop ? ` — will be added to ${pickShop.name}` : ""}. Preview:</p>
          <div className="mt-1 max-h-48 overflow-auto rounded-lg border border-line">
            <table className="w-full text-xs">
              <thead className="bg-sand text-left"><tr><th className="p-1.5">Shop</th><th className="p-1.5">Author</th><th className="p-1.5">★</th><th className="p-1.5">Review</th><th className="p-1.5">Date</th></tr></thead>
              <tbody>
                {rows.slice(0, 8).map((r) => (
                  <tr key={r.row} className="border-t border-line"><td className="p-1.5">{r.shop}</td><td className="p-1.5">{r.author}</td><td className="p-1.5">{r.rating}</td><td className="max-w-[16rem] truncate p-1.5">{r.comment}</td><td className="p-1.5">{r.date}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
          <button type="button" className="btn-primary mt-3" disabled={busy} onClick={run}>{busy ? "Importing…" : `Import ${rows.length} review(s)`}</button>
        </div>
      )}
      {result && (
        <div className="mt-3 rounded-xl bg-sand p-3">
          <p className="font-semibold">{result.imported} imported · {result.duplicates} already there · {result.errors.length} problem row(s)</p>
          {result.errors.length > 0 && (
            <ul className="mt-1 max-h-40 list-disc space-y-0.5 overflow-auto pl-5 text-xs">
              {result.errors.slice(0, 100).map((e, i) => <li key={i}>Row {e.row}: {e.reason}</li>)}
            </ul>
          )}
          <p className="mt-1 text-xs text-muted">Fix the problem rows in your file and upload again — rows already imported are skipped automatically.</p>
        </div>
      )}
    </details>
  );
}

function ReviewsPanel({ flash }: { flash: (m: string) => void }) {
  const [hidden, setHidden] = useState<"" | "true" | "false">("");
  const [q, setQ] = useState("");
  const [res, setRes] = useState<{ total: number; items: { id: string; rating: number; comment: string | null; hidden: boolean; hidden_reason: string | null; created_at: string; shop_name: string; shop_slug: string; author: string; email: string; seller_reply: string | null; source?: string }[] } | null>(null);
  const load = useCallback(() => call<typeof res>("admin_reviews", { p_hidden: hidden === "" ? null : hidden === "true", p_q: q || null, p_limit: 100 }).then(setRes), [hidden, q]);
  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [load]);
  return (
    <div>
      <h1 className="text-2xl">Reviews</h1>
      <p className="text-sm text-muted">Reviews go live immediately. Hide fake or abusive ones — the shop rating updates automatically.</p>
      <ReviewsSheetImport flash={flash} onDone={() => load()} />
      <div className="mt-3 flex flex-wrap gap-2">
        <input className="input max-w-xs" placeholder="Search text or shop" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="input !w-auto" value={hidden} onChange={(e) => setHidden(e.target.value as typeof hidden)}>
          <option value="">All</option><option value="false">Visible</option><option value="true">Hidden</option>
        </select>
      </div>
      <ul className="mt-4 space-y-2">
        {res?.items.map((r) => (
          <li key={r.id} className={`card p-4 ${r.hidden ? "opacity-60" : ""}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm"><strong>{r.author}</strong> {r.source === "google" ? <span className="badge bg-sand text-muted">Google</span> : <span className="text-muted">({r.email})</span>} → <a className="underline" href={`/shops/${r.shop_slug}`} target="_blank">{r.shop_name}</a></p>
              <span className="text-zari-600">{"★".repeat(r.rating)}<span className="text-line">{"★".repeat(5 - r.rating)}</span></span>
            </div>
            <p className="text-xs text-muted">{dateIN(r.created_at)}{r.hidden && ` · hidden${r.hidden_reason ? `: ${r.hidden_reason}` : ""}`}</p>
            {r.comment && <p className="mt-2 text-sm">{r.comment}</p>}
            <button className="btn-outline mt-2 !py-1 text-xs" onClick={async () => {
              const reason = r.hidden ? null : prompt("Reason for hiding (optional)") ?? null;
              await call("admin_set_review_hidden", { p_review: r.id, p_hidden: !r.hidden, p_reason: reason });
              flash(r.hidden ? "Review restored" : "Review hidden");
              load();
            }}>{r.hidden ? "Show again" : "Hide"}</button>
          </li>
        ))}
        {res && res.items.length === 0 && <p className="card p-6 text-center text-muted">No reviews.</p>}
      </ul>
    </div>
  );
}

type AdminTag = TagRef & { hidden: boolean; is_default: boolean; products: number; shops: number; created_by: string | null };
function TagsPanel({ flash }: { flash: (m: string) => void }) {
  const [tags, setTags] = useState<AdminTag[]>([]);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const [onlyCustom, setOnlyCustom] = useState(false);
  const [form, setForm] = useState({ id: null as string | null, name: "", category: "fabric", is_default: true, hidden: false });
  const [merge, setMerge] = useState<{ from: AdminTag; into: string } | null>(null);
  const load = useCallback(() => call<AdminTag[]>("admin_tags").then(setTags), []);
  useEffect(() => { load(); }, [load]);
  const list = tags.filter((t) => (!q || t.name.toLowerCase().includes(q.toLowerCase())) && (!cat || t.category === cat) && (!onlyCustom || !t.is_default));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    try {
      await call("admin_save_tag", { p_id: form.id, p_name: form.name, p_category: form.category, p_is_default: form.is_default, p_hidden: form.hidden });
      flash("Tag saved");
      setForm({ id: null, name: "", category: form.category, is_default: true, hidden: false });
      load();
    } catch (e2) {
      alert(e2 instanceof Error ? e2.message : "Failed");
    }
  }

  return (
    <div>
      <h1 className="text-2xl">Tags</h1>
      <p className="text-sm text-muted">“Common” tags are shown first to sellers and buyers. Sellers can add their own; hide spam or merge duplicates (e.g. “Pattu” into “Pure Pattu”).</p>
      <form onSubmit={save} className="card mt-4 flex flex-wrap items-end gap-2 p-4">
        <div className="min-w-48 flex-1"><label className="label">{form.id ? "Edit tag" : "New tag"}</label><input className="input" required value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} /></div>
        <select className="input !w-auto" value={form.category} onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}>{TAG_CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</select>
        <label className="flex items-center gap-1 text-sm"><input type="checkbox" checked={form.is_default} onChange={(e) => setForm((f) => ({ ...f, is_default: e.target.checked }))} /> Common</label>
        <label className="flex items-center gap-1 text-sm"><input type="checkbox" checked={form.hidden} onChange={(e) => setForm((f) => ({ ...f, hidden: e.target.checked }))} /> Hidden</label>
        <button className="btn-primary">{form.id ? "Save" : "Add"}</button>
        {form.id && <button type="button" className="btn-ghost" onClick={() => setForm({ id: null, name: "", category: "fabric", is_default: true, hidden: false })}>Cancel</button>}
      </form>
      <div className="mt-4 flex flex-wrap gap-2">
        <input className="input max-w-xs" placeholder="Search tags" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="input !w-auto" value={cat} onChange={(e) => setCat(e.target.value)}><option value="">All types</option>{TAG_CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</select>
        <label className="flex items-center gap-1 text-sm"><input type="checkbox" checked={onlyCustom} onChange={(e) => setOnlyCustom(e.target.checked)} /> Seller-created only</label>
      </div>
      <div className="mt-3 overflow-x-auto rounded-2xl border border-line bg-white">
        <table className="w-full text-left text-sm">
          <thead className="bg-sand text-xs uppercase text-muted"><tr><th className="p-2.5">Tag</th><th className="p-2.5">Type</th><th className="p-2.5">Used</th><th className="p-2.5">Created by</th><th className="p-2.5"></th></tr></thead>
          <tbody>
            {list.map((t) => (
              <tr key={t.id} className={`border-t border-line ${t.hidden ? "opacity-50" : ""}`}>
                <td className="p-2.5 font-medium">{t.name} {t.is_default && <span className="badge bg-brand-50 text-brand-800">common</span>} {t.hidden && <span className="badge bg-sand">hidden</span>}</td>
                <td className="p-2.5">{categoryLabel(t.category)}</td>
                <td className="p-2.5">{t.products} sarees · {t.shops} shops</td>
                <td className="p-2.5 text-xs text-muted">{t.created_by ?? "system"}</td>
                <td className="whitespace-nowrap p-2.5 text-right">
                  <button className="btn-ghost !px-2 !py-1 text-xs" onClick={() => setForm({ id: t.id, name: t.name, category: t.category, is_default: t.is_default, hidden: t.hidden })}>Edit</button>
                  <button className="btn-ghost !px-2 !py-1 text-xs" onClick={() => setMerge({ from: t, into: "" })}>Merge…</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {merge && (
        <div className="fixed inset-0 z-[70] grid place-items-center bg-black/40 p-4" onClick={() => setMerge(null)}>
          <div className="card w-full max-w-md p-5" onClick={(e) => e.stopPropagation()}>
            <p className="font-semibold">Merge “{merge.from.name}” into…</p>
            <select className="input mt-3" value={merge.into} onChange={(e) => setMerge({ ...merge, into: e.target.value })}>
              <option value="">Choose a tag</option>
              {tags.filter((t) => t.id !== merge.from.id).map((t) => <option key={t.id} value={t.id}>{t.name} ({categoryLabel(t.category)})</option>)}
            </select>
            <p className="mt-2 text-xs text-muted">All sarees and shops tagged “{merge.from.name}” will move to the chosen tag, then “{merge.from.name}” is deleted.</p>
            <div className="mt-4 flex gap-2">
              <button className="btn-primary" disabled={!merge.into} onClick={async () => { await call("admin_merge_tags", { p_from: merge.from.id, p_into: merge.into }); setMerge(null); flash("Tags merged"); load(); }}>Merge</button>
              <button className="btn-ghost" onClick={() => setMerge(null)}>Cancel</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function PlansPanel({ flash }: { flash: (m: string) => void }) {
  const [plans, setPlans] = useState<(Plan & { active_shops: number })[]>([]);
  const [edit, setEdit] = useState<(Plan & { featuresText: string }) | null>(null);
  const load = useCallback(() => call<(Plan & { active_shops: number })[]>("admin_plans").then(setPlans), []);
  useEffect(() => { load(); }, [load]);
  const blank: Plan & { featuresText: string } = { code: "", name: "", description: "", price_inr: 0, duration_days: 30, max_products: 50, max_photos: 5, featured: false, priority: 0, features: [], active: true, sort_order: 9, featuresText: "", audience: "seller", lead_quota: null, request_quota: null };
  const quota = (k: "lead_quota" | "request_quota") => (e: React.ChangeEvent<HTMLInputElement>) =>
    setEdit((p) => p && { ...p, [k]: e.target.value.trim() === "" ? null : Math.max(0, Number(e.target.value.replace(/\D/g, "")) || 0) });
  const groups: ["seller" | "buyer", string, string][] = [
    ["seller", "Seller plans", "Visibility, catalogue size and how many custom requests a shop can open every 30 days."],
    ["buyer", "Buyer plans (custom requests)", "How many custom saree requests a buyer can send during the plan."],
  ];

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!edit) return;
    try {
      await call("admin_save_plan", { p: { ...edit, features: edit.featuresText.split("\n").map((x) => x.trim()).filter(Boolean) } });
      flash("Plan saved");
      setEdit(null);
      load();
    } catch (e2) {
      alert(e2 instanceof Error ? e2.message : "Failed");
    }
  }
  const num = (k: keyof Plan) => (e: React.ChangeEvent<HTMLInputElement>) => setEdit((p) => p && { ...p, [k]: Number(e.target.value) || 0 });

  return (
    <div>
      <h1 className="text-2xl">Plans</h1>
      <p className="text-sm text-muted">Prices are in rupees including GST. Changing a price affects new purchases only.</p>
      {groups.map(([aud, title, hint]) => (
        <section key={aud} className="mt-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-xl">{title}</h2>
            <button className="btn-ghost text-sm" onClick={() => setEdit({ ...blank, audience: aud, max_products: aud === "buyer" ? 0 : 50, max_photos: aud === "buyer" ? 1 : 5 })}>+ New {aud} plan</button>
          </div>
          <p className="text-xs text-muted">{hint}</p>
          <div className="mt-3 grid gap-3 md:grid-cols-2">
            {plans.filter((p) => (p.audience ?? "seller") === aud).map((p) => (
              <div key={p.code} className={`card p-4 ${p.active ? "" : "opacity-60"}`} data-plan-row={p.code}>
                <div className="flex items-center justify-between"><p className="font-display text-xl">{p.name}</p><button className="btn-ghost !py-1 text-xs" onClick={() => setEdit({ ...p, featuresText: p.features.join("\n") })}>Edit</button></div>
                {aud === "seller" ? (
                  <p className="text-sm">₹{p.price_inr} / {p.duration_days} days · {p.max_products} sarees · {p.max_photos} photos · priority {p.priority}{p.featured ? " · featured" : ""} · requests: <strong>{p.lead_quota == null ? "unlimited" : p.lead_quota === 0 ? "none" : `${p.lead_quota}/month`}</strong></p>
                ) : (
                  <p className="text-sm">₹{p.price_inr} / {p.duration_days} days · <strong>{p.request_quota == null ? "unlimited requests" : `${p.request_quota} requests`}</strong> · priority {p.priority}</p>
                )}
                <p className="text-xs text-muted">code: {p.code}{aud === "seller" && ` · ${p.active_shops} shops on it now`}{p.active ? "" : " · inactive"}</p>
              </div>
            ))}
          </div>
        </section>
      ))}
      {edit && (
        <form onSubmit={save} className="card mt-5 grid gap-3 p-5 sm:grid-cols-2">
          <div><label className="label">Code (permanent)</label><input className="input" required pattern="[a-z0-9_]{2,30}" disabled={plans.some((p) => p.code === edit.code)} value={edit.code} onChange={(e) => setEdit({ ...edit, code: e.target.value })} /></div>
          <div><label className="label">Name</label><input className="input" required value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></div>
          <div className="sm:col-span-2"><label className="label">Description</label><input className="input" value={edit.description ?? ""} onChange={(e) => setEdit({ ...edit, description: e.target.value })} /></div>
          <div><label className="label">Price ₹ (incl. GST)</label><input className="input" inputMode="numeric" value={edit.price_inr} onChange={num("price_inr")} /></div>
          <div><label className="label">Duration (days)</label><input className="input" inputMode="numeric" value={edit.duration_days} onChange={num("duration_days")} /></div>
          {edit.audience !== "buyer" ? (
            <>
              <div><label className="label">Max sarees</label><input className="input" inputMode="numeric" value={edit.max_products} onChange={num("max_products")} /></div>
              <div><label className="label">Max shop photos</label><input className="input" inputMode="numeric" value={edit.max_photos} onChange={num("max_photos")} /></div>
              <div className="sm:col-span-2"><label className="label" htmlFor="pl-lead">Custom requests a shop can open per 30 days</label><input id="pl-lead" className="input" inputMode="numeric" placeholder="Leave empty for unlimited" value={edit.lead_quota ?? ""} onChange={quota("lead_quota")} /><p className="mt-1 text-xs text-muted">Empty = unlimited, notified instantly and gets the head start. 0 = no custom requests. Any number = that many per month, seen after the head start.</p></div>
            </>
          ) : (
            <div className="sm:col-span-2"><label className="label" htmlFor="pl-req">Requests allowed during the plan</label><input id="pl-req" className="input" inputMode="numeric" placeholder="Leave empty for unlimited" value={edit.request_quota ?? ""} onChange={quota("request_quota")} /></div>
          )}
          <div><label className="label">Ranking priority (higher shows first)</label><input className="input" inputMode="numeric" value={edit.priority} onChange={num("priority")} /></div>
          <div><label className="label">Sort order</label><input className="input" inputMode="numeric" value={edit.sort_order} onChange={num("sort_order")} /></div>
          <div className="sm:col-span-2"><label className="label">Features (one per line)</label><textarea className="input min-h-24" value={edit.featuresText} onChange={(e) => setEdit({ ...edit, featuresText: e.target.value })} /></div>
          {edit.audience !== "buyer" && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={edit.featured} onChange={(e) => setEdit({ ...edit, featured: e.target.checked })} /> Featured badge & gold pin</label>}
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={edit.active} onChange={(e) => setEdit({ ...edit, active: e.target.checked })} /> Available to buy</label>
          <div className="flex gap-2 sm:col-span-2"><button className="btn-primary">Save plan</button><button type="button" className="btn-ghost" onClick={() => setEdit(null)}>Cancel</button></div>
        </form>
      )}
    </div>
  );
}

function PaymentsPanel() {
  const [status, setStatus] = useState("paid");
  const [res, setRes] = useState<{ total: number; items: { id: string; shop_name: string; shop_slug: string | null; email: string; plan_code: string; amount_paise: number; status: string; provider: string; razorpay_order_id: string | null; razorpay_payment_id: string | null; method: string | null; note: string | null; error_reason: string | null; created_at: string; paid_at: string | null }[] } | null>(null);
  useEffect(() => { call<typeof res>("admin_payments", { p_status: status || null, p_limit: 200 }).then(setRes); }, [status]);
  const total = res?.items.filter((p) => p.status === "paid").reduce((a, p) => a + p.amount_paise, 0) ?? 0;
  function csv() {
    if (!res) return;
    const rows = [["Date", "Shop", "Email", "Plan", "Amount (INR)", "Status", "Provider", "Method", "Payment ID", "Order ID", "Note"],
      ...res.items.map((p) => [p.paid_at ?? p.created_at, p.shop_name, p.email, p.plan_code, (p.amount_paise / 100).toFixed(2), p.status, p.provider, p.method ?? "", p.razorpay_payment_id ?? "", p.razorpay_order_id ?? "", p.note ?? p.error_reason ?? ""])];
    const blob = new Blob([rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n")], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `sarees-hub-payments-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
  }
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl">Payments</h1>
        <div className="flex gap-2">
          <select className="input !w-auto" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All</option><option value="paid">Paid</option><option value="created">Started (not paid)</option><option value="failed">Failed</option></select>
          <button className="btn-outline" onClick={csv}>Export CSV</button>
        </div>
      </div>
      <p className="text-sm text-muted">{res?.total ?? 0} payments · {paise(total)} collected in this list. Refunds are issued from the Razorpay dashboard.</p>
      <div className="mt-4 overflow-x-auto rounded-2xl border border-line bg-white">
        <table className="w-full text-left text-sm">
          <thead className="bg-sand text-xs uppercase text-muted"><tr><th className="p-2.5">Date</th><th className="p-2.5">Shop / buyer</th><th className="p-2.5">Plan</th><th className="p-2.5">Amount</th><th className="p-2.5">Status</th><th className="p-2.5">Reference</th></tr></thead>
          <tbody>
            {res?.items.map((p) => (
              <tr key={p.id} className="border-t border-line">
                <td className="p-2.5 whitespace-nowrap">{dateIN(p.paid_at ?? p.created_at)}</td>
                <td className="p-2.5">{p.shop_slug ? <a className="underline" href={`/shops/${p.shop_slug}`} target="_blank">{p.shop_name}</a> : <span className="font-medium">{p.shop_name}</span>}<span className="block text-xs text-muted">{p.email}</span></td>
                <td className="p-2.5">{p.plan_code}</td>
                <td className="p-2.5">{paise(p.amount_paise)}</td>
                <td className="p-2.5"><span className={`badge ${p.status === "paid" ? "bg-leaf-50 text-leaf" : p.status === "failed" ? "bg-brand-50 text-brand-800" : "bg-zari-100 text-zari-700"}`}>{p.status === "created" ? "not paid" : p.status}</span></td>
                <td className="p-2.5 font-mono text-xs">{p.provider === "manual" ? `manual · ${p.note ?? ""}` : p.razorpay_payment_id ?? p.razorpay_order_id}{p.error_reason && <span className="block text-brand-700">{p.error_reason}</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function TeamPanel({ flash }: { flash: (m: string) => void }) {
  const [q, setQ] = useState("");
  const [users, setUsers] = useState<{ id: string; email: string; full_name: string | null; created_at: string; is_admin: boolean; shops: number; reviews: number }[]>([]);
  const [email, setEmail] = useState("");
  const load = useCallback(() => call<typeof users>("admin_users", { p_q: q || null, p_limit: 100 }).then(setUsers), [q]);
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);
  async function setAdmin(e: string, make: boolean) {
    try {
      await call("admin_set_admin", { p_email: e, p_admin: make });
      flash(make ? `${e} is now an admin` : `Removed admin: ${e}`);
      load();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed");
    }
  }
  return (
    <div>
      <h1 className="text-2xl">Team & users</h1>
      <form className="card mt-4 flex flex-wrap items-end gap-2 p-4" onSubmit={(e) => { e.preventDefault(); setAdmin(email, true); setEmail(""); }}>
        <div className="flex-1"><label className="label">Add an admin by Google email</label><input type="email" required className="input" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@gmail.com" /></div>
        <button className="btn-primary">Make admin</button>
      </form>
      <input className="input mt-4 max-w-xs" placeholder="Search users" value={q} onChange={(e) => setQ(e.target.value)} />
      <ul className="mt-3 space-y-2">
        {users.map((u) => (
          <li key={u.id} className="card flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
            <span><strong>{u.full_name ?? "—"}</strong> <span className="text-muted">{u.email}</span>{u.is_admin && <span className="badge ml-2 bg-brand-700 text-white">admin</span>}<span className="block text-xs text-muted">Joined {dateIN(u.created_at)} · {u.shops} shops · {u.reviews} reviews</span></span>
            <button className="btn-ghost !py-1 text-xs" onClick={() => setAdmin(u.email, !u.is_admin)}>{u.is_admin ? "Remove admin" : "Make admin"}</button>
          </li>
        ))}
      </ul>
    </div>
  );
}

type RequestRow = { id: string; title: string; status: string; city: string; email: string | null; min_price: number | null; max_price: number | null; image: string | null; responses: number; created_at: string; radius_km: number | null; unlocks: number };
const SETTINGS: [string, string, string][] = [
  ["max_responses_per_request", "Max replies per request", "Stops buyers being flooded; later sellers see “enough replies”."],
  ["request_expiry_days", "Days a request stays open", "Requests close automatically after this."],
  ["head_start_hours", "Head start for unlimited plans (hours)", "Sellers with a limited plan see new requests after this delay."],
  ["max_notified_sellers", "Sellers notified instantly per request", "Nearest unlimited-plan sellers first."],
  ["default_radius_km", "Default distance (km)", "Suggested search radius for buyers."],
];

function RequestsPanel({ flash }: { flash: (m: string) => void }) {
  const [status, setStatus] = useState("open");
  const [q, setQ] = useState("");
  const [res, setRes] = useState<{ total: number; items: RequestRow[] } | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [cfg, setCfg] = useState<Record<string, number> | null>(null);
  const load = useCallback(() => call<{ total: number; items: RequestRow[] }>("admin_requests", { p_status: status || null, p_q: q || null, p_limit: 100 }).then(setRes), [status, q]);
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);
  useEffect(() => { call<Record<string, number>>("admin_settings").then(setCfg); }, []);

  async function saveCfg(e: React.FormEvent) {
    e.preventDefault();
    try {
      await call("admin_save_settings", { p: cfg });
      flash("Settings saved");
    } catch (e2) {
      alert(e2 instanceof Error ? e2.message : "Failed");
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-2xl">Custom requests</h1>
          <div className="flex flex-wrap gap-2">
            <input className="input !w-44" placeholder="Search title, city, email" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search requests" />
            <select className="input !w-auto" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status">
              <option value="">All</option><option value="open">Open</option><option value="expired">Expired</option><option value="closed">Closed</option><option value="hidden">Removed</option>
            </select>
          </div>
        </div>
        <p className="text-sm text-muted">{res?.total ?? 0} requests. Routing: only approved shops within the buyer's distance whose plan allows requests. Change per-plan allowances in <strong>Plans</strong>.</p>
        <ul className="mt-4 space-y-2">
          {res?.items.map((r) => (
            <li key={r.id}>
              <button onClick={() => setOpen(r.id)} className="card flex w-full min-w-0 items-center gap-3 p-3 text-left hover:border-brand-200">
                <div className="h-14 w-12 shrink-0 overflow-hidden rounded-lg bg-sand">{r.image && <img src={mediaUrl(r.image, "thumb")!} alt="" className="h-full w-full object-cover" />}</div>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{r.title}</p>
                  <p className="truncate text-xs text-muted">{r.email} · {r.city} · {r.radius_km ? `${r.radius_km} km` : "anywhere"} · {budgetLabel(r.min_price, r.max_price)} · {timeAgo(r.created_at)}</p>
                </div>
                <div className="shrink-0 text-right text-xs"><StatusBadge status={r.status === "hidden" ? "suspended" : r.status === "open" ? "approved" : "rejected"} /><p className="mt-1 text-muted">{r.unlocks} opened · {r.responses} replies</p></div>
              </button>
            </li>
          ))}
        </ul>
      </div>

      {cfg && (
        <form onSubmit={saveCfg} className="card grid gap-3 p-5 sm:grid-cols-2" aria-labelledby="rq-settings">
          <h2 id="rq-settings" className="text-xl sm:col-span-2">Request rules</h2>
          {SETTINGS.map(([k, l, h]) => (
            <div key={k}>
              <label className="label" htmlFor={`set-${k}`}>{l}</label>
              <input id={`set-${k}`} className="input" inputMode="numeric" value={cfg[k] ?? ""} onChange={(e) => setCfg({ ...cfg, [k]: Number(e.target.value.replace(/\D/g, "")) || 0 })} />
              <p className="mt-1 text-xs text-muted">{h}</p>
            </div>
          ))}
          <div className="sm:col-span-2"><button className="btn-primary">Save rules</button></div>
        </form>
      )}

      {open && <RequestDrawer id={open} onClose={() => setOpen(null)} onChanged={(m) => { flash(m); load(); }} />}
    </div>
  );
}

function RequestDrawer({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: (m: string) => void }) {
  const [d, setD] = useState<RequestDetail | null>(null);
  const load = useCallback(() => call<RequestDetail>("get_request", { p_id: id }).then(setD), [id]);
  useEffect(() => { load(); }, [load]);
  async function setStatus(s: string) {
    const note = s === "hidden" ? prompt("Reason shown to the buyer", "Not a genuine saree request") : null;
    if (s === "hidden" && note === null) return;
    await call("admin_set_request_status", { p_id: id, p_status: s, p_note: note });
    onChanged(s === "hidden" ? "Request removed" : "Request updated");
    load();
  }
  async function hideReply(rid: string, hidden: boolean) {
    await call("admin_set_response_hidden", { p_id: rid, p_hidden: hidden });
    onChanged(hidden ? "Reply hidden" : "Reply restored");
    load();
  }
  return (
    <div className="fixed inset-0 z-[70] flex justify-end bg-black/40" onClick={onClose}>
      <div className="h-full w-full max-w-xl overflow-y-auto bg-cream p-4 shadow-xl sm:p-5" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Request">
        <div className="flex items-center justify-between"><h2 className="text-xl">Request</h2><button className="btn-ghost" onClick={onClose} aria-label="Close">✕</button></div>
        {!d ? <div className="mt-4 h-40 animate-pulse rounded-2xl bg-sand" /> : (
          <div className="mt-3 space-y-4">
            <div className="card p-4">
              <p className="font-semibold">{d.request.title}</p>
              <p className="text-xs text-muted">{d.request.city} · {d.request.radius_km ? `${d.request.radius_km} km` : "anywhere"} · {budgetLabel(d.request.min_price, d.request.max_price)} · {d.request.status}</p>
              {d.request.description && <p className="mt-2 whitespace-pre-line text-sm">{d.request.description}</p>}
              <div className="mt-2 flex gap-2 overflow-x-auto">{d.request.images.map((p) => <img key={p} src={mediaUrl(p, "thumb")!} alt="" className="h-24 w-20 shrink-0 rounded-lg object-cover" />)}</div>
              <div className="mt-3 flex flex-wrap gap-2">
                {d.request.status !== "hidden" && <button className="btn-outline text-sm" onClick={() => setStatus("hidden")}>Remove request</button>}
                {d.request.status !== "open" && <button className="btn-outline text-sm" onClick={() => setStatus("open")}>Re-open</button>}
                {d.request.status === "open" && <button className="btn-ghost text-sm" onClick={() => setStatus("closed")}>Close</button>}
              </div>
            </div>
            <h3 className="font-semibold">Replies ({d.responses.length})</h3>
            {d.responses.map((x) => (
              <div key={x.id} className={`card p-4 text-sm ${x.hidden ? "opacity-60" : ""}`}>
                <div className="flex items-center justify-between gap-2"><a className="font-semibold underline" href={`/shops/${x.shop.slug}`} target="_blank">{x.shop.name}</a><span>{x.price_inr ? `₹${x.price_inr.toLocaleString("en-IN")}` : ""}</span></div>
                <p className="mt-1">{x.message}</p>
                <div className="mt-2 flex gap-2 overflow-x-auto">{x.images.map((p) => <img key={p} src={mediaUrl(p, "thumb")!} alt="" className="h-20 w-16 shrink-0 rounded-lg object-cover" />)}</div>
                <button className="btn-ghost mt-2 -ml-2 text-xs" onClick={() => hideReply(x.id, !x.hidden)}>{x.hidden ? "Restore reply" : "Hide reply"}</button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function AddShopPanel({ onCreated }: { onCreated: (id: string, msg: string) => void }) {
  const [email, setEmail] = useState("");
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl">Add a shop</h1>
        <p className="text-sm text-muted">
          For launch: list shops and weavers you've visited or called, so buyers find a full map from day one.
          It goes live as “Listed by SareesHub”. When the owner signs in with the Google email below (or claims it from the shop page and you verify), it moves to their dashboard.
        </p>
      </div>
      <div className="card p-4">
        <label className="label" htmlFor="add-owner">Owner's Google email (optional)</label>
        <input id="add-owner" className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="owner@gmail.com" />
      </div>
      <ShopForm
        initial={emptyShop()}
        maxPhotos={10}
        submitLabel="Publish listing"
        onSubmit={async (v) => {
          const r = await call<{ id: string; slug: string }>("admin_create_shop", { p: valuesToPayload(v), p_claim_email: email || null });
          onCreated(r.id, "Shop listed");
        }}
      />
    </div>
  );
}

type Report = {
  id: string; reason: string; details: string | null; status: string; admin_note: string | null; created_at: string;
  reporter: string | null; reporter_name: string | null; same_shop_open: number;
  shop: { id: string; slug: string; name: string; city: string; phone: string; status: string; unclaimed: boolean; owner_email: string | null };
};
const REPORT_LABEL: Record<string, string> = {
  closed: "Closed / moved", wrong_phone: "Phone not working", wrong_location: "Wrong map pin", prices: "Prices / sarees not as shown",
  behaviour: "Bad experience", fake: "Fake / fraud", other: "Other", claim: "Owner wants to claim",
};

function ReportsPanel({ flash, onOpen, onChanged }: { flash: (m: string) => void; onOpen: (id: string) => void; onChanged: () => void }) {
  const [status, setStatus] = useState("open");
  const [items, setItems] = useState<Report[] | null>(null);
  const load = useCallback(() => call<Report[]>("admin_reports", { p_status: status || null }).then(setItems), [status]);
  useEffect(() => { load(); }, [load]);
  useReload(load);

  async function resolve(r: Report, st: string) {
    const note = st === "open" ? null : prompt("Note (optional) — what did you do?", "") ;
    if (note === null && st !== "open") return;
    await call("admin_resolve_report", { p_id: r.id, p_status: st, p_note: note });
    flash(st === "dismissed" ? "Dismissed" : "Marked resolved");
    load();
    onChanged();
  }
  async function transfer(r: Report) {
    if (!r.reporter || !confirm(`Did you call ${r.shop.phone} and confirm ${r.reporter} is the owner of ${r.shop.name}?`)) return;
    await call("admin_transfer_shop", { p_shop: r.shop.id, p_email: r.reporter });
    flushNotifications();
    flash("Shop handed over");
    load();
    onChanged();
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl">Reports & claims</h1>
        <select className="input !w-auto" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status">
          <option value="open">Open</option><option value="resolved">Resolved</option><option value="dismissed">Dismissed</option><option value="">All</option>
        </select>
      </div>
      <p className="text-sm text-muted">Buyers report closed shops, wrong numbers or pins; owners ask to claim listings. Call the shop's number to check, then fix the listing, suspend it, or hand it over.</p>
      {!items ? <div className="mt-4 h-32 animate-pulse rounded-2xl bg-sand" /> : items.length === 0 ? (
        <p className="card mt-4 p-8 text-center text-muted">Nothing to check. 🎉</p>
      ) : (
        <ul className="mt-4 space-y-3">
          {items.map((r) => (
            <li key={r.id} className="card p-4 text-sm" data-testid="report">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <span className={`badge ${r.reason === "claim" ? "bg-leaf-50 text-leaf" : r.reason === "fake" ? "bg-brand-50 text-brand-800" : "bg-zari-100 text-zari-700"}`}>{REPORT_LABEL[r.reason] ?? r.reason}</span>
                  <p className="mt-1 font-semibold">{r.shop.name} <span className="font-normal text-muted">· {r.shop.city}</span></p>
                  <p className="text-xs text-muted">
                    {r.shop.unclaimed ? "Listed by us" : `Owner ${r.shop.owner_email ?? "—"}`} · shop {r.shop.status} · <a className="underline" href={telLink(r.shop.phone)}>{r.shop.phone}</a>
                    {r.same_shop_open > 1 && <strong className="text-brand-800"> · {r.same_shop_open} open reports</strong>}
                  </p>
                </div>
                <span className="text-xs text-muted">{timeAgo(r.created_at)}</span>
              </div>
              {r.details && <p className="mt-2 rounded-lg bg-sand/60 p-2">“{r.details}”</p>}
              <p className="mt-1 text-xs text-muted">From {r.reporter_name ?? ""} {r.reporter}</p>
              {r.admin_note && <p className="mt-1 text-xs">Note: {r.admin_note}</p>}
              <div className="mt-3 flex flex-wrap gap-2">
                <button className="btn-outline !py-1.5 text-xs" onClick={() => onOpen(r.shop.id)}>Open shop</button>
                {r.reason === "claim" && r.status === "open" && <button className="btn-primary !py-1.5 text-xs" onClick={() => transfer(r)}>Verified — hand over</button>}
                {r.status === "open" ? (
                  <>
                    <button className="btn-ghost !py-1.5 text-xs" onClick={() => resolve(r, "resolved")}>Resolved</button>
                    <button className="btn-ghost !py-1.5 text-xs text-muted" onClick={() => resolve(r, "dismissed")}>Dismiss</button>
                  </>
                ) : (
                  <button className="btn-ghost !py-1.5 text-xs" onClick={() => resolve(r, "open")}>Re-open</button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ─────────────────────────── Advertisement panel ───────────────────────────
type AdData = { id?: string; image_url: string | null; text: string | null; link: string | null };

type AdReq = { id: string; shop_name: string; city: string; text: string | null; image_url: string | null; link: string; status: string; created_at: string };

function AdRequests({ flash, onApproved }: { flash: (m: string) => void; onApproved: () => void }) {
  const [rows, setRows] = useState<AdReq[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const load = useCallback(() => {
    call<AdReq[]>("admin_list_ad_requests", { p_status: "pending" }).then(setRows).catch(() => {});
  }, []);
  useEffect(load, [load]);
  async function decide(r: AdReq, approve: boolean) {
    let note: string | null = null;
    if (!approve) note = prompt("Reason (the seller will see this):") ?? null;
    else if (!confirm("Approve? This replaces the ad that is live now.")) return;
    setBusy(r.id);
    try {
      await call("admin_review_ad_request", { p_id: r.id, p_approve: approve, p_note: note });
      flash(approve ? "Approved and live" : "Rejected");
      load();
      if (approve) onApproved();
    } catch (e) {
      flash(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(null);
    }
  }
  if (rows.length === 0) return null;
  return (
    <div className="mt-4">
      <h2 className="text-lg">Seller requests ({rows.length})</h2>
      <ul className="mt-2 space-y-2">
        {rows.map((r) => (
          <li key={r.id} className="card flex flex-wrap items-center gap-3 p-3">
            {r.image_url && <img src={mediaUrl(r.image_url, "thumb") ?? ""} alt="" className="h-16 w-16 rounded-lg object-cover" />}
            <div className="min-w-0 flex-1">
              <p className="font-medium">{r.text || "(picture only)"}</p>
              <p className="text-xs text-muted">{r.shop_name} · {r.city}</p>
              <a href={safeHttpUrl(r.link) ?? "#"} target="_blank" rel="noopener noreferrer" className="block truncate text-xs text-green-700 underline">{r.link}</a>
            </div>
            <button className="btn-primary !py-1.5" disabled={busy === r.id} onClick={() => decide(r, true)}>Approve</button>
            <button className="btn-outline !py-1.5" disabled={busy === r.id} onClick={() => decide(r, false)}>Reject</button>
          </li>
        ))}
      </ul>
    </div>
  );
}

type Broadcast = { id: string; audience: string; detail: string | null; title: string; recipients: number; created_at: string };
const AUDIENCES: [string, string][] = [
  ["picked", "Pick people (search and tick)"],
  ["free_sellers", "Sellers on the Free plan"],
  ["free_buyers", "Buyers on the Free plan"],
  ["plan", "Sellers on a plan…"],
  ["buyer_plan", "Buyers on a plan…"],
  ["pending_sellers", "Sellers waiting for approval"],
  ["sellers", "All sellers"],
  ["buyers", "All buyers (no shop)"],
  ["all", "Everyone"],
  ["user", "One person (type an email)"],
];
type Person = { id: string; email: string | null; full_name: string | null; shops: string[] };
const TEMPLATES: { label: string; audience: string; title: string; body: string; link: string }[] = [
  { label: "Welcome", audience: "picked", title: "Welcome to SareesHub", body: "Thank you for joining. Find saree shops and weavers near you, or send a custom saree request.", link: "/" },
  { label: "Offer: upgrade plan", audience: "plan", title: "Special offer on SareesHub plans", body: "Upgrade this week and get more reach, more sarees and buyer requests near you.", link: "/seller?tab=plan" },
  { label: "Finish your listing", audience: "pending_sellers", title: "Complete your shop listing", body: "Add timings and at least 3 sarees so your shop is ready to go live.", link: "/seller" },
  { label: "Unlock custom requests", audience: "plan", title: "Buyers near you are asking for sarees", body: "Choose a plan that includes custom requests to see and reply to them.", link: "/seller?tab=plan" },
];

function NotifyPanel({ flash }: { flash: (m: string) => void }) {
  const [aud, setAud] = useState("picked");
  const [email, setEmail] = useState("");
  const [plans, setPlans] = useState<{ code: string; name: string; price_inr: number }[]>([]);
  const [plan, setPlan] = useState("");
  const [bplans, setBplans] = useState<{ code: string; name: string; price_inr: number }[]>([]);
  const [bplan, setBplan] = useState("");
  const [q, setQ] = useState("");
  const [found, setFound] = useState<Person[]>([]);
  const [picked, setPicked] = useState<Person[]>([]);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [link, setLink] = useState("/seller?tab=plan");
  const [mail, setMail] = useState(false);
  const [count, setCount] = useState<number | null>(null);
  const [countErr, setCountErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [hist, setHist] = useState<Broadcast[]>([]);
  const detail = aud === "user" ? email : aud === "plan" ? plan : aud === "buyer_plan" ? bplan : aud === "picked" ? picked.map((p) => p.id).join(",") : null;

  const loadHist = useCallback(() => { call<Broadcast[]>("admin_broadcasts").then(setHist).catch(() => {}); }, []);
  useEffect(() => {
    loadHist();
    call<{ code: string; name: string; price_inr: number }[]>("list_plans", { p_audience: "seller" }).then((p) => { setPlans(p); if (p[0]) setPlan(p[0].code); }).catch(() => {});
    call<{ code: string; name: string; price_inr: number }[]>("list_plans", { p_audience: "buyer" }).then((p) => { setBplans(p); if (p[0]) setBplan(p[0].code); }).catch(() => {});
  }, [loadHist]);
  useEffect(() => {
    if (q.trim().length < 2) { setFound([]); return; }
    const t = setTimeout(() => { call<Person[]>("admin_search_people", { p_q: q }).then(setFound).catch(() => setFound([])); }, 300);
    return () => clearTimeout(t);
  }, [q]);
  const togglePick = (p: Person) => setPicked((cur) => (cur.some((x) => x.id === p.id) ? cur.filter((x) => x.id !== p.id) : [...cur, p]));
  useEffect(() => {
    setCount(null);
    setCountErr(null);
    if (aud === "user" && !email.includes("@")) return;
    if (aud === "plan" && !plan) return;
    if (aud === "buyer_plan" && !bplan) return;
    if (aud === "picked" && picked.length === 0) return;
    const t = setTimeout(() => { call<number>("admin_audience_count", { p_audience: aud, p_detail: detail }).then(setCount).catch((x) => { setCount(null); setCountErr(x instanceof Error ? x.message : "Failed"); }); }, 300);
    return () => clearTimeout(t);
  }, [aud, email, plan, bplan, detail]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!count) return flash("No one matches this audience.");
    if (!confirm(`Send to ${count} ${count === 1 ? "person" : "people"}? This cannot be undone.`)) return;
    setBusy(true);
    try {
      const r = await call<{ sent: number }>("admin_send_notification", { p_audience: aud, p_detail: detail, p_title: title, p_body: body, p_link: link || null, p_email: mail });
      flushNotifications();
      flash(`Sent to ${r.sent}`);
      setTitle(""); setBody("");
      if (aud === "picked") setPicked([]);
      loadHist();
    } catch (x) {
      flash(x instanceof Error ? x.message : "Failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="max-w-2xl">
      <h2 className="text-xl">Send notifications</h2>
      <p className="mt-1 text-sm text-muted">Shows in the bell icon of each person. Use it for a single message, a broadcast, or an offer for a plan.</p>
      <div className="mt-3 flex flex-wrap gap-1.5">
        <span className="self-center text-xs font-semibold text-muted">Quick start:</span>
        {TEMPLATES.map((t) => (
          <button key={t.label} type="button" className="chip" onClick={() => { setAud(t.audience); setTitle(t.title); setBody(t.body); setLink(t.link); }}>{t.label}</button>
        ))}
      </div>
      <form onSubmit={send} className="card mt-3 space-y-4 p-5">
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="n-a">Send to</label>
            <select id="n-a" className="input" value={aud} onChange={(e) => setAud(e.target.value)}>
              {AUDIENCES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </div>
          {aud === "user" && (
            <div>
              <label className="label" htmlFor="n-e">Their email</label>
              <input id="n-e" className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@gmail.com" />
            </div>
          )}
          {aud === "buyer_plan" && (
            <div>
              <label className="label" htmlFor="n-bp">Buyer plan</label>
              <select id="n-bp" className="input" value={bplan} onChange={(e) => setBplan(e.target.value)}>
                {bplans.map((p) => <option key={p.code} value={p.code}>{p.name}{p.price_inr === 0 ? " (free)" : ` (₹${p.price_inr})`}</option>)}
              </select>
            </div>
          )}
          {aud === "plan" && (
            <div>
              <label className="label" htmlFor="n-p">Plan</label>
              <select id="n-p" className="input" value={plan} onChange={(e) => setPlan(e.target.value)}>
                {plans.map((p) => <option key={p.code} value={p.code}>{p.name}{p.price_inr === 0 ? " (free)" : ` (₹${p.price_inr})`}</option>)}
              </select>
            </div>
          )}
        </div>
        {aud === "picked" && (
          <div>
            <label className="label" htmlFor="n-q">Search by shop name, person name or email</label>
            <input id="n-q" className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. Arani, Sai, gmail…" autoComplete="off" />
            {found.length > 0 && (
              <ul className="mt-2 max-h-56 divide-y divide-line overflow-y-auto rounded-xl border border-line bg-white">
                {found.map((p) => (
                  <li key={p.id}>
                    <label className="flex cursor-pointer items-start gap-2.5 px-3 py-2 text-sm hover:bg-sand">
                      <input type="checkbox" className="mt-1" checked={picked.some((x) => x.id === p.id)} onChange={() => togglePick(p)} />
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{p.full_name || p.email}</span>
                        <span className="block truncate text-xs text-muted">{p.email}{p.shops.length > 0 ? ` · ${p.shops.slice(0, 2).join(", ")}${p.shops.length > 2 ? ` +${p.shops.length - 2}` : ""}` : ""}</span>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            )}
            {q.trim().length >= 2 && found.length === 0 && <p className="mt-2 text-xs text-muted">No one found.</p>}
            {picked.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {picked.map((p) => (
                  <button key={p.id} type="button" className="chip" onClick={() => togglePick(p)} title="Remove">
                    {p.full_name || p.email} ×
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        <p className="text-sm">{count == null ? (countErr ? <span className="text-brand-700">Could not check who this reaches: {countErr}</span> : <span className="text-muted">Choose who to send to…</span>) : <>This reaches <strong>{count}</strong> {count === 1 ? "person" : "people"}.</>}</p>
        <div>
          <label className="label" htmlFor="n-t">Title *</label>
          <input id="n-t" className="input" required maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="n-b">Message</label>
          <textarea id="n-b" className="input min-h-24" maxLength={400} value={body} onChange={(e) => setBody(e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="n-l">Opens this page when tapped</label>
          <input id="n-l" className="input" value={link} onChange={(e) => setLink(e.target.value)} placeholder="/seller?tab=plan" />
          <p className="mt-1 text-xs text-muted">Must start with /. Examples: /seller?tab=plan · /requests · /map</p>
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={mail} onChange={(e) => setMail(e.target.checked)} /> Also send as an email (only if email is set up)</label>
        <button className="btn-primary" disabled={busy || !count}>{busy ? "Sending…" : "Send notification"}</button>
      </form>

      {hist.length > 0 && (
        <div className="mt-6">
          <h3 className="text-lg">Recently sent</h3>
          <ul className="mt-2 space-y-2">
            {hist.map((h) => (
              <li key={h.id} className="card p-3 text-sm">
                <p className="font-medium">{h.title}</p>
                <p className="text-xs text-muted">{AUDIENCES.find(([v]) => v === h.audience)?.[1] ?? h.audience}{h.detail ? ` · ${h.detail}` : ""} · {h.recipients} sent · {dateIN(h.created_at)}</p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function AdsPanel({ flash }: { flash: (m: string) => void }) {
  const [ad, setAd] = useState<AdData | null>(null);
  const [form, setForm] = useState({ text: "", link: "" });
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [active, setActive] = useState(true);

  const load = useCallback(async () => {
    const res = await call<AdData | null>("get_active_ad");
    if (res) {
      setAd(res);
      setForm({ text: res.text ?? "", link: res.link ?? "" });
      if (res.image_url) setImagePreview(mediaUrl(res.image_url) ?? null);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  function onFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0] ?? null;
    setImageFile(f);
    if (f) setImagePreview(URL.createObjectURL(f));
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    setBusy(true);
    try {
      let imagePath = ad?.image_url ?? null;
      if (imageFile) {
        imagePath = await uploadPhoto(imageFile, "shops");
      }
      await call("admin_upsert_ad", {
        p_image_url: imagePath,
        p_text: form.text || null,
        p_link: form.link || null,
        p_active: active,
      });
      flash(active ? "Advertisement saved and live" : "Advertisement deactivated");
      load();
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : "Save failed");
    } finally {
      setBusy(false);
    }
  }

  async function deactivate() {
    if (!confirm("Turn off the flying bird advertisement?")) return;
    setBusy(true);
    try {
      await call("admin_upsert_ad", { p_active: false });
      flash("Advertisement turned off");
      setAd(null);
      setImagePreview(null);
      setForm({ text: "", link: "" });
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <h1 className="text-2xl">Advertisement</h1>
      <p className="mt-1 text-sm text-muted">
        The flying bird banner appears on the map page. Upload an image, add a caption and link — it loops continuously across the screen.
      </p>
      <AdRequests flash={flash} onApproved={load} />

      {ad?.image_url && (
        <div className="card mt-4 flex items-center gap-4 p-4">
          <img src={mediaUrl(ad.image_url, "thumb") ?? ""} alt="Current ad" className="h-20 w-28 rounded-lg object-cover" />
          <div className="min-w-0 flex-1">
            <p className="font-medium">{ad.text ?? <span className="text-muted italic">No caption</span>}</p>
            {ad.link && <p className="mt-0.5 truncate text-xs text-muted">{ad.link}</p>}
            <span className="mt-1 inline-block rounded-full bg-leaf-50 px-2 py-0.5 text-xs text-leaf">Live on map</span>
          </div>
          <button className="btn-ghost !py-1.5 text-xs text-brand-800" onClick={deactivate} disabled={busy}>
            Turn off
          </button>
        </div>
      )}

      <form onSubmit={save} className="card mt-4 space-y-4 p-4">
        <div>
          <label className="label">Banner image</label>
          <input type="file" accept="image/*" onChange={onFileChange} className="input" />
          {imagePreview && (
            <img src={imagePreview} alt="Preview" className="mt-2 h-32 rounded-xl object-contain border border-sand" />
          )}
        </div>
        <div>
          <label className="label" htmlFor="ad-text">Caption text</label>
          <input id="ad-text" className="input" value={form.text} onChange={(e) => setForm((f) => ({ ...f, text: e.target.value }))}
            placeholder="e.g. Exclusive Kanjeevaram — Shop Now!" />
        </div>
        <div>
          <label className="label" htmlFor="ad-link">Click-through URL</label>
          <input id="ad-link" className="input" type="url" value={form.link} onChange={(e) => setForm((f) => ({ ...f, link: e.target.value }))}
            placeholder="https://sareeshub.in/shops/..." />
        </div>
        <label className="flex cursor-pointer items-center gap-2 text-sm">
          <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} className="rounded" />
          Active (show on map)
        </label>
        {err && <p className="text-sm text-brand-800">{err}</p>}
        <button type="submit" className="btn-primary w-full" disabled={busy}>
          {busy ? "Saving…" : "Save advertisement"}
        </button>
      </form>
    </div>
  );
}
