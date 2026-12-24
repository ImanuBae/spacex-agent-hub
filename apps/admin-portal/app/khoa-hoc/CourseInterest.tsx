"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { InterestSource } from "@spacex/contracts";
import { studentLoginPath } from "../../lib/student-destination";
import "./interest.css";

const permission = "hub-interest-consent";
let firstPage = true;
const stored = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };
let favorites: Promise<string[] | null> | undefined;
function loadFavorites() {
  if (!favorites) {
    favorites = fetch("/api/interest", { cache: "no-store" }).then(async r => r.ok ? (await r.json()).data as string[] : null)
      .catch(() => null).finally(() => { setTimeout(() => { favorites = undefined; }, 0); });
  }
  return favorites;
}
export function journeyFor(packageId: string) {
  try { return sessionStorage.getItem("hub-interest-view:" + packageId) ?? undefined; } catch { return undefined; }
}
export function CourseView({ packageId }: { packageId: string }) {
  const sent = useRef(false), id = useRef("");
  useEffect(() => {
    function visible() {
      if (document.hidden || sent.current) return;
      const navigation = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
      id.current ||= firstPage && navigation?.type === "reload" && history.state?.interestView || crypto.randomUUID();
      firstPage = false;
      history.replaceState({ ...history.state, interestView: id.current }, "");
      try { sessionStorage.setItem("hub-interest-view:" + packageId, id.current); } catch { /* Tracking never blocks a course page. */ }
      sent.current = true;
      let visitor: string | null = null, session: string | null = null;
      try {
        if (stored(permission) === "yes") {
          visitor = stored("hub-interest-visitor") || crypto.randomUUID();
          localStorage.setItem("hub-interest-visitor", visitor);
          const previous = JSON.parse(stored("hub-interest-session") || "null");
          session = previous && Date.now() - previous.at < 1800000 ? previous.id : crypto.randomUUID();
          localStorage.setItem("hub-interest-session", JSON.stringify({ id: session, at: Date.now() }));
        }
      } catch { visitor = null; session = null; }
      const source = InterestSource.safeParse(new URL(location.href).searchParams.get("from"));
      void fetch("/api/interest", { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: id.current, packageId, source: source.success ? source.data : document.referrer ? "unknown" : "direct", visitor, session }),
      }).catch(() => undefined);
    }
    const frame = requestAnimationFrame(visible);
    const restored = (event: PageTransitionEvent) => { if (event.persisted) { sent.current = false; id.current = ""; visible(); } };
    window.addEventListener("pageshow", restored);
    let lastTouch = 0;
    const touch = () => {
      if (document.hidden || Date.now() - lastTouch < 60000 || stored(permission) !== "yes") return;
      lastTouch = Date.now();
      try {
        const previous = JSON.parse(stored("hub-interest-session") || "null");
        if (previous) localStorage.setItem("hub-interest-session", JSON.stringify({ ...previous, at: lastTouch }));
      } catch { /* A visitor may disable browser storage. */ }
    };
    for (const event of ["pointerdown", "keydown", "scroll"]) window.addEventListener(event, touch, { passive: true });
    document.addEventListener("visibilitychange", visible);
    return () => { cancelAnimationFrame(frame); window.removeEventListener("pageshow", restored); document.removeEventListener("visibilitychange", visible);
      for (const event of ["pointerdown", "keydown", "scroll"]) window.removeEventListener(event, touch);
      sent.current = false; id.current = "";
    };
  }, [packageId]);
  return null;
}

export function FavoriteCourse({ courseId, packageId }: { courseId: string; packageId: string }) {
  const [active, setActive] = useState(false), [busy, setBusy] = useState(false), [login, setLogin] = useState(false), [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    const load = () => void loadFavorites().then(ids => { if (live) setActive(ids?.includes(courseId) ?? false); });
    load(); window.addEventListener("hub:favorites", load); window.addEventListener("focus", load);
    return () => { live = false; window.removeEventListener("hub:favorites", load); window.removeEventListener("focus", load); };
  }, [courseId]);
  async function change() {
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/interest", { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ kind: "favorite", courseId, active: !active }) });
      if (response.status === 401) { setLogin(true); return; }
      if (!response.ok) throw new Error();
      setActive(!active); favorites = undefined; window.dispatchEvent(new Event("hub:favorites"));
    } catch { setError("Chưa lưu được yêu thích. Hãy thử lại."); }
    finally { setBusy(false); }
  }
  return <div className="course-favorite"><button type="button" className="btn btn-outline" aria-pressed={active} disabled={busy} onClick={() => void change()}>
    <span aria-hidden="true">{active ? "♥" : "♡"}</span> {active ? "Đã yêu thích" : "Yêu thích"}
  </button>{login && <p><Link href={studentLoginPath(`/khoa-hoc/${packageId}?favorite=1`)}>Đăng nhập rồi xác nhận yêu thích khóa này</Link></p>}
    {error && <p role="alert">{error}</p>}</div>;
}
