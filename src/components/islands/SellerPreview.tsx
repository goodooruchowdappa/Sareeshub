import { useEffect, useState } from "react";
import MapExplorer from "./MapExplorer";
import { rpc, supabase } from "../../lib/supabase";
import { loadMe, requireSession } from "../../lib/session";

type Shop = { id: string; name: string; status: string; lat: number; lng: number };

/** "How buyers see me": the real map with only this seller's shop on it. */
export default function SellerPreview() {
  const [shop, setShop] = useState<Shop | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    requireSession().then(async (s) => {
      if (!s) return;
      const m = await loadMe(true);
      const want = new URLSearchParams(location.search).get("shop");
      const id = m?.shops.find((x) => x.id === want)?.id ?? m?.shops[0]?.id;
      if (!id) return setErr("Register your shop first.");
      try {
        const r = await rpc<{ shop: Shop }>(supabase(), "my_shop", { p_shop: id });
        setShop(r.shop);
      } catch (e) {
        setErr(e instanceof Error ? e.message : "Couldn't load your shop.");
      }
    });
  }, []);

  if (err) return <p className="m-4 rounded-xl bg-brand-50 p-4 text-brand-800">{err}</p>;
  if (!shop) return <p className="m-4 text-muted">Loading your map…</p>;
  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line bg-gold-100/60 px-4 py-2 text-sm">
        <span><strong>Preview:</strong> this is how buyers see the map. Only your shop is shown here.</span>
        {shop.status !== "approved" && <span className="text-brand-800">Your shop is not approved yet, so buyers can't see it until we approve it.</span>}
        <a href="/seller" className="btn-outline ml-auto !py-1.5">← Back to dashboard</a>
      </div>
      <div className="relative min-h-0 flex-1">
        <MapExplorer previewShopId={shop.id} previewCenter={[shop.lng, shop.lat]} />
      </div>
    </div>
  );
}
