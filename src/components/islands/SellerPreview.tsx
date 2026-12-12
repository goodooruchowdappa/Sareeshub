import { useEffect, useState } from "react";
import MapExplorer from "./MapExplorer";
import type { ShopCard, TagRef } from "../../lib/types";
import { rpc, supabase } from "../../lib/supabase";
import { loadMe, requireSession } from "../../lib/session";

type Shop = Record<string, unknown> & { id: string; name: string; status: string; lat: number; lng: number };

/** "How buyers see me": the real map with only this seller's shop on it. */
export default function SellerPreview() {
  const [shop, setShop] = useState<{ shop: Shop; card: ShopCard } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    requireSession().then(async (s) => {
      if (!s) return;
      const m = await loadMe(true);
      const want = new URLSearchParams(location.search).get("shop");
      const id = m?.shops.find((x) => x.id === want)?.id ?? m?.shops[0]?.id;
      if (!id) return setErr("Register your shop first.");
      try {
        const r = await rpc<{ shop: Shop; tags: TagRef[] }>(supabase(), "my_shop", { p_shop: id });
        const x = r.shop as Record<string, any>;
        const card: ShopCard = {
          id: x.id, slug: x.slug, name: x.name, kind: x.kind, tagline: x.tagline ?? null, locality: x.locality ?? null,
          city: x.city, state: x.state ?? null, country: x.country ?? "India", lat: x.lat, lng: x.lng,
          cover: (x.photos as string[] | null)?.[0] ?? null, rating_avg: x.rating_avg ?? 0, rating_count: x.rating_count ?? 0,
          phone: x.phone ?? "", whatsapp: x.whatsapp ?? null, hours: x.hours ?? null, featured: !!x.featured, priority: x.priority ?? 0,
          distance_km: null, tags: r.tags.map((t) => t.name),
        };
        setShop({ shop: r.shop, card });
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
        {shop.shop.status !== "approved" && <span className="text-brand-800">Your shop is waiting for approval. Buyers will see it like this once we approve it.</span>}
        <a href="/seller" className="btn-outline ml-auto !py-1.5">← Back to dashboard</a>
      </div>
      <div className="relative min-h-0 flex-1">
        <MapExplorer previewShop={shop.card} previewCenter={[shop.shop.lng, shop.shop.lat]} />
      </div>
    </div>
  );
}
