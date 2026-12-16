import { useEffect, useState } from "react";
import { rpc, supabase } from "../../lib/supabase";
import { buyPlan } from "../../lib/checkout";
import { dateIN } from "../../lib/format";
import type { Me, Plan } from "../../lib/types";

function requestsLine(p: Plan) {
  if (p.lead_quota === 0) return "No custom saree requests";
  if (p.lead_quota == null) return "Unlimited custom saree requests";
  return `${p.lead_quota} custom saree requests a month`;
}

/** Seller plan cards with Razorpay checkout: current plan, upgrades and renewals in one place. */
export default function ShopPlans({
  me, shopId, shopPhone, currentCode, approved, onPaid, columns = "md:grid-cols-2 xl:grid-cols-4",
}: {
  me: Me; shopId: string; shopPhone?: string | null; currentCode: string; approved: boolean;
  onPaid: (message: string) => void | Promise<void>; columns?: string;
}) {
  const [plans, setPlans] = useState<Plan[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    rpc<Plan[]>(supabase(), "list_plans").then(setPlans).catch(() => setErr("Couldn't load plans."));
  }, []);
  const current = plans.find((p) => p.code === currentCode);

  async function buy(code: string) {
    setErr(null);
    setBusy(code);
    try {
      const r = await buyPlan(shopId, code, { name: me.full_name ?? undefined, email: me.email, contact: shopPhone ?? undefined });
      await onPaid(`Payment successful! Plan active until ${dateIN(r.ends_at)}.`);
    } catch (e) {
      const m = e instanceof Error ? e.message : "Payment failed.";
      if (m !== "Payment cancelled.") setErr(m);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-3">
      {!approved && <p className="rounded-xl bg-zari-100 p-3 text-sm text-zari-700">You can buy a plan once your shop is approved.</p>}
      {err && <p className="rounded-xl bg-brand-50 p-3 text-sm text-brand-800" role="alert">{err}</p>}
      <div className={`grid gap-4 ${columns}`}>
        {plans.map((p) => {
          const isCurrent = p.code === currentCode;
          const upgrade = !!current && p.price_inr > current.price_inr;
          const paid = p.price_inr > 0;
          return (
            <div key={p.code} className={`card relative flex min-w-0 flex-col p-5 ${isCurrent ? "ring-2 ring-brand-700" : p.featured ? "ring-1 ring-gold-300" : ""}`} data-plan={p.code}>
              {isCurrent && <span className="badge absolute right-4 top-4 bg-brand-50 text-brand-800">Your plan</span>}
              {!isCurrent && p.featured && <span className="badge absolute right-4 top-4 bg-zari-100 text-zari-700">Most popular</span>}
              <p className="font-display text-xl">{p.name}</p>
              <p className="mt-1">
                <span className="font-display text-3xl text-brand-800">{paid ? `₹${p.price_inr.toLocaleString("en-IN")}` : "Free"}</span>
                {paid && <span className="text-xs text-muted"> / {p.duration_days} days</span>}
              </p>
              <p className="mt-2 rounded-lg bg-sand px-2.5 py-1.5 text-sm font-semibold">{requestsLine(p)}</p>
              <ul className="mt-3 flex-1 space-y-1 text-sm">{p.features.map((f) => <li key={f}>✓ {f}</li>)}</ul>
              {paid ? (
                <button className={`${upgrade ? "btn-gold" : "btn-primary"} mt-4`} disabled={!approved || !!busy} onClick={() => buy(p.code)}>
                  {busy === p.code ? "Opening payment…" : isCurrent ? "Renew / extend" : upgrade ? `Upgrade to ${p.name}` : `Choose ${p.name}`}
                </button>
              ) : (
                <p className="mt-4 text-center text-xs text-muted">{isCurrent ? "Your current plan" : "Included for every shop"}</p>
              )}
            </div>
          );
        })}
      </div>
      <p className="text-xs text-muted">
        Secure payments by Razorpay — UPI, cards, netbanking and wallets. Prices include GST. Plans don't auto-renew; pay again any time to extend.{" "}
        <a className="underline" href="/refund-policy">Refund policy</a>.
      </p>
    </div>
  );
}
