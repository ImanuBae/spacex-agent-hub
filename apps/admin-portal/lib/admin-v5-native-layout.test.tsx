import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { UserRole } from "./roles";

const fixture = vi.hoisted(() => ({
  role: "center_director" as UserRole, pathname: "/dashboard/overview", active: true,
}));
vi.mock("next/navigation", () => ({
  usePathname: () => fixture.pathname,
  useRouter: () => ({ replace: vi.fn() }),
}));
vi.mock("../app/ui/fonts", () => ({ inter: { className: "fixture-font" } }));
vi.mock("../src/context/AuthContext", () => ({
  AuthProvider: ({ children }: { children: ReactNode }) => children,
  useAuth: () => ({
    user: { id: "cafe0000-0000-4000-8000-000000000001", name: "Nhan su fixture", role: fixture.role, active: fixture.active, branchIds: ["cafe0000-0000-4000-8000-000000000011"] },
    loading: false, error: null, reload: vi.fn(),
  }),
}));

import DashboardShell from "../app/dashboard/DashboardShell";
import OverviewPage from "../app/dashboard/overview/page";
afterEach(() => { fixture.role = "center_director"; fixture.pathname = "/dashboard/overview"; fixture.active = true; });

describe("Admin V5 native layout, authorization and priority", () => {
  it("renders the full director shell and keeps the existing role navigation", () => {
    const html = renderToStaticMarkup(<DashboardShell><OverviewPage /></DashboardShell>);
    expect(html).toContain('data-testid="admin-v5-shell"');
    expect(html).toContain('class="admin-v5-topbar"');
    expect(html).toContain('data-portal-backdrop="admin"');
    expect(html).toContain('data-portal-stream="admin"');
    expect(html).toContain('data-portal-orbit="admin"');
    expect(html).toContain('portal-orbit-ring');
    expect(html).not.toContain('circle cx="1220" cy="140"');
    expect(html).toContain('class="admin-v5-workspace"');
    expect(html).toContain('id="hub-sidebar"');
    expect(html).toContain('/dashboard/reconciliation');
    expect(html).toContain('/dashboard/enrollments');
    expect(html).toContain("Hàng chờ công việc");
    expect(html).toContain("Việc cần xử lý");
    const queue = html.indexOf('data-testid="admin-work-queue"');
    const report = html.indexOf('id="report-heading"');
    const aggregate = html.indexOf('data-testid="admin-aggregate-insights"');
    expect(queue).toBeGreaterThan(-1);
    expect(report).toBeGreaterThan(queue);
    expect(aggregate).toBeGreaterThan(report);
    expect(html).not.toContain("Vai trò kiểm thử");
  });

  it("keeps the same V5 structure for branch directors without center-only menu", () => {
    fixture.role = "branch_director";
    const html = renderToStaticMarkup(<DashboardShell><OverviewPage /></DashboardShell>);
    expect(html).toContain('data-testid="admin-v5-shell"');
    expect(html).toContain("Chi nhánh được cấp");
    expect(html).not.toContain('href="/dashboard/operations"');
    expect(html).not.toContain("Toàn trung tâm");
  });

  it("preserves staff shell and existing route denial; no unverified V5 controls", () => {
    for (const role of ["teacher", "accountant", "admissions"] as const) {
      fixture.role = role;
      fixture.pathname = "/dashboard/overview";
      const denied = renderToStaticMarkup(<DashboardShell><OverviewPage /></DashboardShell>);
      expect(denied).not.toContain('data-testid="admin-v5-shell"');
      expect(denied).not.toContain('data-testid="admin-work-queue"');
      expect(denied).not.toContain('data-portal-backdrop="admin"');
      expect(denied).toContain('role="alert"');
    }
    fixture.role = "admissions"; fixture.pathname = "/dashboard/leads";
    const permitted = renderToStaticMarkup(<DashboardShell><p>Existing leads</p></DashboardShell>);
    expect(permitted).toContain("Existing leads");
    expect(permitted).not.toContain('data-testid="admin-v5-shell"');
  });
});
