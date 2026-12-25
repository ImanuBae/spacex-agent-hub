import { NextResponse } from "next/server";
import type { MlSystemStatusResponse, ModelLiveStatusView } from "@spacex/contracts";
import { authenticatedFetch } from "../../../lib/server-session";

function backendOrigin(name: string, fallback: string) {
  return (process.env[name] ?? fallback).replace(/\/$/, "");
}

async function fetchJsonWithTimeout<T>(url: string, headers: Record<string, string>, timeoutMs = 1800): Promise<T> {
  const response = await fetch(url, {
    headers,
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return (await response.json()) as T;
}

export async function GET() {
  const authRes = await authenticatedFetch("/api/v1/auth/me");
  if (!authRes.ok) {
    return NextResponse.json({ error: { code: "UNAUTHORIZED", message: "Yêu cầu đăng nhập quản trị." } }, { status: 401 });
  }
  let role: string | undefined;
  let active = false;
  try {
    const me = (await authRes.json()) as { data?: { role?: string; active?: boolean } };
    role = me.data?.role;
    active = me.data?.active === true;
  } catch {
    return NextResponse.json({ error: { code: "UNAUTHORIZED", message: "Phiên đăng nhập không hợp lệ." } }, { status: 401 });
  }
  if (!active || (role !== "center_director" && role !== "branch_director")) {
    return NextResponse.json({ error: { code: "FORBIDDEN", message: "Chỉ giám đốc được xem trạng thái vận hành ML." } }, { status: 403 });
  }

  const secret = process.env.ML_CONSENT_SECRET;
  const headers: Record<string, string> = secret ? { "x-ml-consent-secret": secret } : {};
  const conversationUrl = backendOrigin("CONVERSATION_URL", "http://conversation:4007");
  const catalogUrl = backendOrigin("CATALOG_URL", "http://catalog:4001");
  const crmUrl = backendOrigin("CRM_URL", "http://crm:4005");

  const [convRes, catRes, crmRes] = await Promise.allSettled([
    fetchJsonWithTimeout<{ data?: { models?: ModelLiveStatusView[] } }>(`${conversationUrl}/internal/ml/status`, headers),
    fetchJsonWithTimeout<{ data?: { models?: ModelLiveStatusView[] } }>(`${catalogUrl}/internal/ml/status`, headers),
    fetchJsonWithTimeout<{
      data?: { ledgerTableReady?: boolean; activeGrants?: number | null; totalEvents?: number | null; policiesCount?: number };
    }>(`${crmUrl}/internal/ml/status`, headers),
  ]);

  const unavailableServices: string[] = [];
  const models: ModelLiveStatusView[] = [];
  if (convRes.status === "fulfilled" && Array.isArray(convRes.value.data?.models)) {
    models.push(...convRes.value.data.models);
  } else {
    unavailableServices.push("conversation");
  }
  if (catRes.status === "fulfilled" && Array.isArray(catRes.value.data?.models)) {
    models.push(...catRes.value.data.models);
  } else {
    unavailableServices.push("catalog");
  }
  const governance = crmRes.status === "fulfilled" && crmRes.value.data
    ? {
        reachable: true,
        ledgerTableReady: crmRes.value.data.ledgerTableReady === true,
        activeGrants: crmRes.value.data.activeGrants ?? null,
        totalEvents: crmRes.value.data.totalEvents ?? null,
        policiesCount: crmRes.value.data.policiesCount ?? 0,
      }
    : (() => {
        unavailableServices.push("crm");
        return { reachable: false, ledgerTableReady: false, activeGrants: null, totalEvents: null, policiesCount: 0 };
      })();

  const body: MlSystemStatusResponse = {
    checkedAt: new Date().toISOString(),
    models,
    governance,
    unavailableServices,
  };
  return NextResponse.json({ data: body }, { headers: { "cache-control": "no-store" } });
}
