import { useCallback, useEffect, useState } from "react";
import ImageUploader from "./ImageUploader";
import { rpc, supabase } from "../../lib/supabase";
import { dateIN, mediaUrl } from "../../lib/format";

type Req = { id: string; text: string | null; image_url: string | null; link: string; status: "pending" | "approved" | "rejected"; admin_note: string | null; created_at: string };

const STATUS: Record<Req["status"], { label: string; cls: string }> = {
  pending: { label: "Waiting for approval", cls: "bg-gold-100 text-gold-700" },
  approved: { label: "Approved — live on the map", cls: "bg-green-50 text-green-800" },
  rejected: { label: "Not approved", cls: "bg-brand-50 text-brand-800" },
};

/** Seller asks for the flying-bird banner on the map; admin approves it. */
export default function SellerAdvertise({ shopId, flash }: { shopId: string; flash: (m: string) => void }) {
  const [reqs, setReqs] = useState<Req[]>([]);
  const [text, setText] = useState("");
  const [link, setLink] = useState("");
  const [img, setImg] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(() => {
    rpc<Req[]>(supabase(), "my_ad_requests", { p_shop: shopId }).then(setReqs).catch(() => {});
  }, [shopId]);
  useEffect(load, [load]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    let l = link.trim();
    if (l && !/^https?:\/\//i.test(l)) l = `https://${l}`;
    setBusy(true);
    try {
      await rpc(supabase(), "submit_ad_request", { p_shop: shopId, p_text: text, p_image_url: img[0] ?? null, p_link: l });
      setText(""); setLink(""); setImg([]);
      flash("Sent! We will check it and tell you soon.");
      load();
    } catch (x) {
      setErr(x instanceof Error ? x.message : "Couldn't send.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl">
      <h2 className="text-2xl">Advertise on the map</h2>
      <p className="mt-1 text-muted">
        A small bird flies over the map carrying your banner. When someone taps it, they go to your link — your shop page, Instagram, WhatsApp, anything. We check every request first.
      </p>
      <form onSubmit={submit} className="card mt-5 space-y-5 p-5">
        <div>
          <label className="label" htmlFor="ad-t">Short text (shown on the banner)</label>
          <input id="ad-t" className="input !py-3 text-base" maxLength={80} value={text} onChange={(e) => setText(e.target.value)} placeholder="e.g. Diwali pattu sarees, 10% off" />
        </div>
        <ImageUploader label="Banner picture (optional)" hint="A saree or your logo. Keep it simple." value={img} onChange={setImg} max={1} folder="shops" />
        <div>
          <label className="label" htmlFor="ad-l">Where should it go when tapped? *</label>
          <input id="ad-l" className="input !py-3 text-base" required inputMode="url" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://sareeshub.in/shops/your-shop" />
          <p className="mt-1 text-xs text-muted">Tip: use your Sarees Hub shop page, or a WhatsApp link like https://wa.me/91XXXXXXXXXX</p>
        </div>
        {err && <p className="rounded-xl bg-brand-50 p-3 text-sm text-brand-800">{err}</p>}
        <button className="btn-primary w-full !py-3 text-base" disabled={busy}>{busy ? "Sending…" : "Send for approval"}</button>
      </form>

      {reqs.length > 0 && (
        <div className="mt-6">
          <h3 className="text-lg">Your requests</h3>
          <ul className="mt-2 space-y-2">
            {reqs.map((r) => (
              <li key={r.id} className="card flex items-center gap-3 p-3">
                {r.image_url && <img src={mediaUrl(r.image_url, "thumb") ?? ""} alt="" className="h-14 w-14 rounded-lg object-cover" />}
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{r.text || "(picture only)"}</p>
                  <p className="truncate text-xs text-muted">{r.link} · {dateIN(r.created_at)}</p>
                  {r.admin_note && <p className="text-xs text-muted">Note: {r.admin_note}</p>}
                </div>
                <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${STATUS[r.status].cls}`}>{STATUS[r.status].label}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
