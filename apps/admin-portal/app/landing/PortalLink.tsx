"use client";

import Link from "next/link";
import { getMenuByRole } from "../../lib/roles";
import { useAuth } from "../../src/context/AuthContext";
import RelayIcon from "./RelayIcon";

export default function PortalLink({ portal, className }: {
  portal: "current" | "student" | "staff";
  className?: string;
}) {
  const { user } = useAuth();
  const staffHome = user?.active ? getMenuByRole(user.role)[0]?.href : undefined;
  const student = user?.active && user.role === "student";
  const staff = portal === "staff" || (portal === "current" && Boolean(staffHome));
  const href = staff ? staffHome ?? "/login" : student ? "/student" : "/student/login";
  const label = staff
    ? staffHome ? "Vào làm việc" : "Đăng nhập nhân viên"
    : student ? "Vào học tiếp" : "Cổng học viên";
  return (
    <Link className={className} href={href}>
      {portal === "current" && <RelayIcon name="rocket_launch" />}
      {label}
    </Link>
  );
}
