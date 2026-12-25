import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import PortalCosmicBackdrop from "../app/ui/PortalCosmicBackdrop";
import PortalOrbitLayer from "../app/ui/PortalOrbitLayer";

describe("Stitch V5 portal cosmic motion primitives", () => {
  it("renders animated canvas backdrop for student and admin without static cosmic SVGs", () => {
    const studentHtml = renderToStaticMarkup(<PortalCosmicBackdrop variant="student" />);
    expect(studentHtml).toContain('data-portal-backdrop="student"');
    expect(studentHtml).toContain('data-portal-stream="student"');
    expect(studentHtml).toContain("<canvas");
    expect(studentHtml).not.toContain("<svg");

    const adminHtml = renderToStaticMarkup(<PortalCosmicBackdrop variant="admin" />);
    expect(adminHtml).toContain('data-portal-backdrop="admin"');
    expect(adminHtml).toContain('data-portal-stream="admin"');
    expect(adminHtml).toContain("<canvas");
    expect(adminHtml).not.toContain("<svg");
  });

  it("renders orbit rings and particle canvas for student and admin", () => {
    const studentOrbit = renderToStaticMarkup(<PortalOrbitLayer variant="student" />);
    expect(studentOrbit).toContain('class="portal-orbit-layer"');
    expect(studentOrbit).toContain('class="portal-orbit-ring"');
    expect(studentOrbit).toContain('class="portal-orbit-ring is-inner"');
    expect(studentOrbit).toContain('data-portal-orbit="student"');
    expect(studentOrbit).not.toContain("<svg");

    const adminOrbit = renderToStaticMarkup(<PortalOrbitLayer variant="admin" />);
    expect(adminOrbit).toContain('class="portal-orbit-layer is-admin-orbit"');
    expect(adminOrbit).toContain('data-portal-orbit="admin"');
    expect(adminOrbit).not.toContain("<svg");
  });
});
