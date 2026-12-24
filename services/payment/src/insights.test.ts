import type { Express, Request, RequestHandler, Response } from "express";
import type { Pool } from "pg";
import type { AuthConfig } from "@spacex/auth";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { registerPaymentInsights } from "./insights.js";

const verify = vi.hoisted(() => vi.fn());
vi.mock("@spacex/auth", async importOriginal => ({
  ...await importOriginal<typeof import("@spacex/auth")>(),
  verifyReportingMachine: verify,
}));

const auth: AuthConfig = {
  secret: "synthetic-fixture-only-not-a-production-secret",
  issuer: "fixture", audience: "fixture", identityUrl: "http://127.0.0.1:1",
};

function registered(query: ReturnType<typeof vi.fn>) {
  let handler: RequestHandler | undefined;
  const get = vi.fn((path: string, callback: RequestHandler) => {
    expect(path).toBe("/internal/reporting/course-source");
    handler = callback;
  });
  registerPaymentInsights({ get } as unknown as Express, { query } as unknown as Pool, auth);
  expect(get).toHaveBeenCalledTimes(1);
  const request = {
    get: (name: string) => name === "authorization" ? "Bearer fixture-token" : undefined,
    query: { start: "2026-01-02", end: "2026-01-02", dataset: "synthetic" },
  } as unknown as Request;
  const set = vi.fn();
  const json = vi.fn();
  const response = { set, json } as unknown as Response;
  set.mockReturnValue(response);
  return {
    set, json,
    invoke: () => {
      if (!handler) throw Error("Expected registered Payment insights handler");
      return handler(request, response, vi.fn());
    },
  };
}

describe("Payment course-source allocation conservation query", () => {
  beforeEach(() => { verify.mockReset(); verify.mockResolvedValue(undefined); });

  it("keeps machine authorization, exact date window and unique allocation/residual movement identity", async () => {
    const query = vi.fn().mockResolvedValue({ rows: [] });
    const route = registered(query);
    await route.invoke();
    expect(verify).toHaveBeenCalledWith(auth, "fixture-token", "payment");
    expect(query).toHaveBeenCalledTimes(1);
    const [sql, args] = query.mock.calls[0] as [string, string[]];
    expect(args).toEqual(["2026-01-02", "2026-01-02"]);
    expect(sql).toContain("l.id::text || ':' || p.id::text AS id");
    expect(sql).toContain("a.amount AS received");
    expect(sql).toContain("l.id::text || ':unassigned'");
    expect(sql).toContain("l.amount-coalesce(a.allocated,0)");
    expect(sql).toContain("SELECT sum(amount) AS allocated FROM payment_allocations WHERE ledger_id=l.id");
    expect(sql).toContain("WHERE l.amount>coalesce(a.allocated,0)");
    expect(sql).not.toContain("onlineCheckout");
    expect(sql).toContain("CASE WHEN l.provider='SEPAY' THEN 'live' ELSE 'synthetic' END");
    expect(sql).toContain("x.id::text");
    expect(sql).toContain("at>=($1::date::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh')");
    expect(sql).toContain("at<(($2::date+1)::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh')");
    expect(route.set).toHaveBeenCalledWith("cache-control", "no-store");
    expect(route.json).toHaveBeenCalledWith({ data: [] });
  });

  it("does not query payment records when machine authorization is denied", async () => {
    verify.mockRejectedValue(new Error("fixture authorization denied"));
    const query = vi.fn();
    const route = registered(query);
    await expect(route.invoke()).rejects.toThrow("fixture authorization denied");
    expect(query).not.toHaveBeenCalled();
    expect(route.json).not.toHaveBeenCalled();
  });
});