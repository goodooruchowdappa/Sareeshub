import webpush from "web-push";
import { PUBLIC_VAPID_PUBLIC_KEY } from "astro:env/client";
import { getSecret, VAPID_SUBJECT } from "astro:env/server";
import { serviceClient } from "./razorpay.server";

type Job = { id: string; title: string; body: string | null; link: string | null; endpoint: string; p256dh: string; auth: string };

/** Sends queued notifications to the devices that allowed alerts. Does nothing until the VAPID keys are set. */
export async function flushPush(): Promise<{ sent: number; skipped?: string }> {
  const priv = getSecret("VAPID_PRIVATE_KEY");
  if (!priv || !PUBLIC_VAPID_PUBLIC_KEY) return { sent: 0, skipped: "push not configured" };
  const sb = serviceClient();
  const { data, error } = await sb.rpc("notifications_to_push", { p_limit: 100 });
  if (error) {
    console.error("[push] queue", error.message);
    return { sent: 0, skipped: "queue unavailable" };
  }
  const jobs = (data as Job[]) ?? [];
  if (jobs.length === 0) return { sent: 0 };

  webpush.setVapidDetails(VAPID_SUBJECT, PUBLIC_VAPID_PUBLIC_KEY, priv);
  const dead: string[] = [];
  let sent = 0;
  await Promise.all(
    jobs.map(async (j) => {
      const raw = j.link ?? "/";
      const link = raw.startsWith("/") && !raw.startsWith("//") && !raw.includes("://") ? raw : "/";
      try {
        await webpush.sendNotification(
          { endpoint: j.endpoint, keys: { p256dh: j.p256dh, auth: j.auth } },
          JSON.stringify({ id: j.id, title: j.title.replace(/Sarees Hub/g, "SareesHub"), body: j.body?.replace(/Sarees Hub/g, "SareesHub") ?? "", link }),
          { TTL: 60 * 60 * 24, urgency: "normal" },
        );
        sent++;
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) dead.push(j.endpoint);
        else console.error("[push] send", code, (e as Error).message);
      }
    }),
  );
  if (dead.length) await sb.rpc("delete_push_endpoints", { p_endpoints: dead });
  return { sent };
}
