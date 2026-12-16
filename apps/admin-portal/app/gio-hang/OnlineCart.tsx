"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { conflictingClasses, type PublicClass, type PublicOffer } from "@spacex/contracts";
import { dateTime, money } from "../../lib/services/classes";
import Checkout from "../khoa-hoc/[packageId]/Checkout";
import CourseCover from "../khoa-hoc/CourseCover";
import { removeCartPackages, useCart } from "./cart-storage";

async function fetchData<T>(url: string, signal: AbortSignal): Promise<T> {
  const result = await fetch(url, { signal, cache: "no-store" });
  if (!result.ok) throw new Error("Không tải được gói học.");
  return (await result.json()).data;
}

export default function OnlineCart() {
  const ids = useCart().join(",");
  const [loaded, setLoaded] = useState<{ key: string; lines: Awaited<ReturnType<typeof loadCart>> }>();
  const [selected, select] = useState<Record<string, string>>({});
  const [retry, setRetry] = useState(0);

  async function loadCart(key: string, signal: AbortSignal) {
    return Promise.all(key.split(",").filter(Boolean).map(async packageId => {
      try {
        const [offer, classes] = await Promise.all([
          fetchData<PublicOffer>(`/api/v1/public-offers/${packageId}`, signal),
          fetchData<PublicClass[]>(`/api/v1/public-checkouts/classes/${packageId}`, signal),
        ]);
        return { packageId, offer, classes: classes.filter(cls => cls.mode === "online" && cls.availableSeats > 0) };
      } catch {
        return { packageId, offer: null, classes: [] };
      }
    }));
  }

  useEffect(() => {
    if (!ids) return;
    const controller = new AbortController();
    void loadCart(ids, controller.signal).then(lines => {
      if (!controller.signal.aborted) setLoaded({ key: ids, lines });
    });
    return () => controller.abort();
  }, [ids, retry]);

  const lines = ids && loaded?.key === ids ? loaded.lines : [];
  const selectedClass = (line: (typeof lines)[number]) => line.classes.find(cls => cls.id === selected[line.packageId]) ?? line.classes[0];
  const classes = lines.map(selectedClass).filter((cls): cls is PublicClass => Boolean(cls));
  const conflict = conflictingClasses(classes);
  const amountDue = lines.reduce((sum, line) => sum + (line.offer?.priceVnd ?? 0), 0);

  return <Checkout cart={{
    selections: classes.map(cls => ({ packageId: cls.packageId, classId: cls.id })),
    blocked: !lines.length || lines.length !== classes.length || Boolean(conflict),
    complete: removeCartPackages,
    summary: lines.length > 0 && <>
      <h3>Tóm tắt giỏ hàng</h3>
      <dl className="cart-prices">
        {lines.map(({ packageId, offer }) => <div key={packageId}>
          <dt>{offer?.courseName ?? "Gói chưa tải được"}</dt><dd>{offer ? money(offer.priceVnd) : "—"}</dd>
        </div>)}
      </dl>
      <p className="cart-total">Tổng học phí dự kiến <strong>{money(amountDue)}</strong></p>
    </>,
    content: <>
      {conflict && <p className="cart-conflict" role="alert">{conflict[0].cls.name} và {conflict[1].cls.name} trùng lịch lúc {dateTime(conflict[1].startsAt)}. Hãy đổi lớp hoặc bỏ một gói.</p>}
      {!ids ? <p>Giỏ hàng đang trống. <Link href="/khoa-hoc">Xem các lớp online</Link></p>
        : !lines.length ? <p role="status">Đang tải gói học và lịch lớp…</p> : <ul className="cart-items">
          {lines.map(line => {
            const cls = selectedClass(line);
            return <li key={line.packageId}>
              <div className="cart-item-heading">
                {line.offer && <CourseCover code={line.offer.courseCode} />}
                <div>{line.offer ? <>
                  <h3><Link href={`/khoa-hoc/${line.packageId}`}>{line.offer.courseName}</Link></h3>
                  <p>{line.offer.packageName} · {money(line.offer.priceVnd)}</p>
                </> : <h3>Gói học chưa tải được</h3>}</div>
                <button className="btn btn-outline" type="button" onClick={() => removeCartPackages([line.packageId])}
                  aria-label={`Bỏ ${line.offer?.packageName ?? "gói học"} khỏi giỏ`}>Bỏ gói</button>
              </div>
              {!line.offer ? <button className="btn btn-ghost" type="button" onClick={() => setRetry(value => value + 1)}>Tải lại gói</button>
                : !cls ? <p className="checkout-error">Gói này hiện chưa có lớp online còn chỗ.</p>
                : <>
                  <label htmlFor={`cart-class-${line.packageId}`}>Lớp online</label>
                  <select id={`cart-class-${line.packageId}`} value={cls.id}
                    onChange={event => select(current => ({ ...current, [line.packageId]: event.target.value }))}>
                    {line.classes.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
                  </select>
                  {cls.selfPaced ? <p>Tự học theo tiến độ riêng</p> : <details>
                    <summary>Xem lịch {cls.sessionCount} buổi</summary>
                    <ul>{cls.sessions?.map(session => <li key={session.startsAt}>{dateTime(session.startsAt)} – {dateTime(session.endsAt)}</li>)}</ul>
                  </details>}
                </>}
            </li>;
          })}
        </ul>}
    </>,
  }} />;
}
