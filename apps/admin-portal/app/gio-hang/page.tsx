import type { Metadata } from "next";
import Link from "next/link";
import PublicHeader from "../ui/PublicHeader";
import { inter } from "../ui/fonts";
import OnlineCart from "./OnlineCart";
import "../landing/landing.css";
import "../ui/theme.css";
import "../khoa-hoc/courses.css";
import "../khoa-hoc/[packageId]/checkout.css";
import "./cart.css";

export const metadata: Metadata = { title: "Giỏ hàng · SpaceX Agent Hub" };

export default function CartPage() {
  return <div className={`ascend public-page course-page ${inter.className}`}>
    <PublicHeader current="cart" />
    <main className="public-frame course-content course-checkout online-cart">
      <Link className="offer-back" href="/khoa-hoc">← Tiếp tục xem khóa học</Link>
      <h1 className="public-display">Giỏ hàng</h1>
      <OnlineCart />
    </main>
  </div>;
}
