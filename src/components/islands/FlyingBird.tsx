import { useEffect, useRef } from "react";
import { mediaUrl } from "../../lib/format";

export type AdData = { image_url: string | null; text: string | null; link: string | null } | null;

/**
 * Advertisement carried by a bird that glides around the map.
 *
 * The flight is driven by requestAnimationFrame in pixels per second, so the speed is the
 * same on every phone and desktop (CSS animations with %/vw units were fast on wide screens
 * and crawled on small ones). The bird steers toward random waypoints with a limited turn
 * rate, bobs gently, flaps then glides, and the banner hangs below it and sways in turns.
 * The bird always stays inside the map and the banner text is never mirrored.
 */
const safeLink = (l: string) => (/^https?:\/\//i.test(l) || (l.startsWith("/") && !l.startsWith("//")) ? l : "/");

export default function FlyingBird({ ad }: { ad: AdData }) {
  const has = !!ad && !!(ad.image_url || ad.text);
  const lane = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const bird = useRef<SVGSVGElement>(null);
  const wingL = useRef<SVGGElement>(null);
  const wingR = useRef<SVGGElement>(null);
  const hang = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!has) return;
    const laneEl = lane.current, rootEl = root.current;
    if (!laneEl || !rootEl) return;

    const rand = (a: number, b: number) => a + Math.random() * (b - a);
    const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
    const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

    let W = laneEl.clientWidth, H = laneEl.clientHeight;
    let w = rootEl.offsetWidth, h = rootEl.offsetHeight;
    let x = rand(0, Math.max(1, W - w)), y = rand(0, Math.max(1, (H - h) * 0.6));
    let heading = Math.random() < 0.5 ? 0 : Math.PI;
    let face = Math.cos(heading) >= 0 ? 1 : -1;
    let sway = 0;
    let wp = { x, y };
    let t = 0, last = 0, raf = 0;

    const pick = () => {
      const maxX = Math.max(0, W - w), maxY = Math.max(0, H - h);
      for (let i = 0; i < 8; i++) {
        const c = { x: rand(0, maxX), y: rand(0, maxY) };
        if (Math.hypot(c.x - x, c.y - y) > Math.min(260, maxX * 0.4 + 80)) return c;
      }
      return { x: rand(0, maxX), y: rand(0, maxY) };
    };
    wp = pick();

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (!last) last = now;
      const dt = Math.min(0.05, (now - last) / 1000); // clamp so a stalled tab doesn't teleport the bird
      last = now;
      t += dt;

      W = laneEl.clientWidth; H = laneEl.clientHeight;
      w = rootEl.offsetWidth; h = rootEl.offsetHeight;
      const maxX = Math.max(0, W - w), maxY = Math.max(0, H - h);
      const small = W < 640;

      // Steer toward the waypoint with a limited turn rate so paths are smooth arcs.
      if (Math.hypot(wp.x - x, wp.y - y) < 70) wp = pick();
      const diff = wrap(Math.atan2(wp.y - y, wp.x - x) - heading);
      const turn = clamp(diff, -0.7 * dt, 0.7 * dt);
      heading += turn;

      const base = small ? 46 : 58; // px per second, identical on any screen of that class
      const speed = base * (1 + 0.15 * Math.sin(t * 0.45));
      x += Math.cos(heading) * speed * dt;
      y += Math.sin(heading) * speed * dt * 0.55; // flatter than horizontal: reads as gliding
      if (x < 0 || x > maxX || y < 0 || y > maxY) {
        x = clamp(x, 0, maxX);
        y = clamp(y, 0, maxY);
        wp = pick();
      }

      // Face the direction of travel; turn around smoothly.
      face += ((Math.cos(heading) >= 0 ? 1 : -1) - face) * Math.min(1, dt * 5);
      const bob = Math.sin(t * 2.1) * 5;
      rootEl.style.transform = `translate3d(${x.toFixed(1)}px,${(y + bob).toFixed(1)}px,0)`;
      if (bird.current) bird.current.style.transform = `scaleX(${face.toFixed(3)})`;

      // Flap for a few seconds, then glide with wings out.
      const flapAmt = clamp(Math.sin(t * 0.55) * 1.6 + 0.5, 0, 1);
      const ang = flapAmt * Math.sin(t * 9) * 26 + (1 - flapAmt) * -6;
      wingL.current?.setAttribute("transform", `rotate(${(-ang).toFixed(1)} 40 20)`);
      wingR.current?.setAttribute("transform", `rotate(${ang.toFixed(1)} 40 20)`);

      // Banner swings against the direction of turning.
      sway += ((-turn / Math.max(dt, 0.001)) * 6 + Math.sin(t * 1.3) * 1.5 - sway) * Math.min(1, dt * 3);
      if (hang.current) hang.current.style.transform = `rotate(${clamp(sway, -14, 14).toFixed(2)}deg)`;
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [has]);

  if (!has || !ad) return null;
  const imgUrl = ad.image_url ? mediaUrl(ad.image_url) : null;

  const card = (
    <div
      style={{
        position: "relative",
        background: "rgba(255,255,255,0.96)",
        borderRadius: 10,
        boxShadow: "0 3px 12px rgba(0,0,0,0.2)",
        padding: "5px 9px 6px",
        maxWidth: 140,
        textAlign: "center",
        border: "1px solid rgba(0,0,0,0.08)",
      }}
    >
      <span style={{ position: "absolute", top: 2, right: 5, fontSize: 8, fontWeight: 700, letterSpacing: 0.4, color: "#8a8a8a" }}>AD</span>
      {imgUrl && (
        <img
          src={imgUrl}
          alt=""
          draggable={false}
          style={{ display: "block", margin: "0 auto", width: "auto", maxWidth: "100%", maxHeight: 34, objectFit: "contain", borderRadius: 4, marginBottom: ad.text ? 3 : 0 }}
        />
      )}
      {ad.text && (
        <p style={{ margin: 0, fontSize: 11, fontWeight: 600, color: "#1a1a1a", lineHeight: 1.35, wordBreak: "break-word" }}>{ad.text}</p>
      )}
    </div>
  );

  return (
    <div ref={lane} aria-hidden={!ad.link} style={{ position: "absolute", inset: 0, overflow: "hidden", pointerEvents: "none", zIndex: 10 }}>
      <div ref={root} style={{ position: "absolute", top: 0, left: 0, display: "flex", flexDirection: "column", alignItems: "center", willChange: "transform", userSelect: "none" }}>
        <svg ref={bird} viewBox="0 0 80 40" width="72" height="36" style={{ display: "block", filter: "drop-shadow(0 2px 3px rgba(0,0,0,0.3))" }} aria-hidden>
          <g ref={wingL}>
            <path d="M40 20 Q24 5 3 12 Q9 16 12 18 Q26 22 40 21Z" fill="#242424" />
          </g>
          <g ref={wingR}>
            <path d="M40 20 Q56 5 77 12 Q71 16 68 18 Q54 22 40 21Z" fill="#242424" />
          </g>
          <path d="M33 21 L20 25 L21 20 L22 17Z" fill="#242424" />
          <ellipse cx="40" cy="20.5" rx="9" ry="3.8" fill="#1a1a1a" />
          <circle cx="49" cy="19" r="3.2" fill="#1a1a1a" />
          <path d="M51.6 18.2 L57 19.6 L51.6 20.4Z" fill="#c8922a" />
          <circle cx="50" cy="18.4" r="0.7" fill="#fff" />
        </svg>
        <div ref={hang} style={{ transformOrigin: "50% 0", display: "flex", flexDirection: "column", alignItems: "center", pointerEvents: ad.link ? "auto" : "none" }}>
          <svg width="40" height="9" viewBox="0 0 40 9" style={{ display: "block", marginTop: -3 }} aria-hidden>
            <path d="M20 0 L6 9 M20 0 L34 9" stroke="#6b6052" strokeWidth="0.8" fill="none" />
          </svg>
          {ad.link ? (
            <a href={safeLink(ad.link)} rel="sponsored noopener" aria-label={ad.text ?? "Advertisement"} style={{ textDecoration: "none" }}>
              {card}
            </a>
          ) : (
            card
          )}
        </div>
      </div>
    </div>
  );
}
