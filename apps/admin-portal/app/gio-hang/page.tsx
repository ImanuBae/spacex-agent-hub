import type { Metadata } from "next";
import Link from "next/link";
import PublicHeader, { PublicFooter } from "../ui/PublicHeader";
import OnlineCart from "./OnlineCart";
import "../landing/landing.css";
import "../ui/theme.css";
import "../khoa-hoc/courses.css";
import "../khoa-hoc/[packageId]/checkout.css";
import "./cart.css";

export const metadata: Metadata = { title: "Giỏ hàng · SpaceX Agent Hub" };

export default function CartPage() {
  return <div className="ascend public-page course-page">
    <a className="skip-link" href="#cart-main">Đến nội dung chính</a>
    <PublicHeader current="cart" />
    <main className="public-frame course-content course-checkout online-cart" id="cart-main" tabIndex={-1}>
      <Link className="offer-back" href="/khoa-hoc">← Tiếp tục xem khóa học</Link>
      <h1 className="public-display">Giỏ hàng</h1>
      <p className="cart-intro">Chọn lịch cho từng gói online trước khi đăng ký.</p>
      <OnlineCart />
    </main>
    <PublicFooter />
  </div>;
}
