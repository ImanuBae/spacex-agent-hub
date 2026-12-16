"use client";

import { useSyncExternalStore } from "react";
import Link from "next/link";
import { OnlineCheckoutLimit } from "@spacex/contracts";

const storage = "hub-online-cart";
function subscribe(update: () => void) {
  window.addEventListener(storage, update);
  window.addEventListener("storage", update);
  return () => {
    window.removeEventListener(storage, update);
    window.removeEventListener("storage", update);
  };
}
function snapshot() { return localStorage.getItem(storage) ?? ""; }

export function useCart() {
  return useSyncExternalStore(subscribe, snapshot, () => "").split(",")
    .filter(value => /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value)).slice(0, OnlineCheckoutLimit);
}
export function removeCartPackages(ids: string[]) {
  save(snapshot().split(",").filter(value => value && !ids.includes(value)));
}
function save(ids: string[]) {
  localStorage.setItem(storage, ids.join(","));
  window.dispatchEvent(new Event(storage));
}
export function AddOnlinePackage({ packageId }: { packageId: string }) {
  const ids = useCart();
  return ids.includes(packageId)
    ? <Link className="btn btn-outline" href="/gio-hang">Đã thêm · Xem giỏ hàng</Link>
    : <button className="btn btn-primary" type="button" disabled={ids.length >= OnlineCheckoutLimit}
      onClick={() => save([...ids, packageId])}>{ids.length >= OnlineCheckoutLimit ? "Giỏ hàng đã đầy" : "Thêm vào giỏ hàng"}</button>;
}
export function CartLink({ current }: { current?: boolean }) {
  const ids = useCart();
  return <Link href="/gio-hang" className="public-cart" aria-current={current ? "page" : undefined}>
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 4h2l3 11h10l3-8H6" /><circle cx="9" cy="20" r="1" /><circle cx="18" cy="20" r="1" />
    </svg>
    <span className="public-cart-label">Giỏ hàng</span>{ids.length > 0 && <span>({ids.length})</span>}
  </Link>;
}
