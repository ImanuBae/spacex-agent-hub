import { z } from "zod";
import {
  ClassRegistrationEligibilityResponse,
  isClassCandidateRegisterable,
  type PublicOfferSearch,
} from "@spacex/contracts";
import type {
  ClassEligibilityLookup,
  OfferEligibilityFact,
  RankerCandidate,
  RankingFields,
} from "./offer-ranker.js";

export const DEFAULT_CLASS_ELIGIBILITY_TIMEOUT_MS = 1_500;
export const DEFAULT_MAX_ELIGIBILITY_AGE_MS = 10_000;
export const DEFAULT_MAX_CLOCK_SKEW_MS = 5_000;

export type ClassEligibilityOptions = Readonly<{
  timeoutMs?: number;
  maxAgeMs?: number;
  maxFutureSkewMs?: number;
  now?: () => number;
}>;

const Envelope = z.object({
  data: ClassRegistrationEligibilityResponse,
}).strict();

const canonicalId = (value: unknown): value is string =>
  typeof value === "string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value);

function parseClassOrigin(classUrl?: string): string | undefined {
  if (typeof classUrl !== "string" || !classUrl.trim()) return undefined;
  try {
    const url = new URL(classUrl.trim());
    if ((url.protocol !== "http:" && url.protocol !== "https:") ||
        url.username || url.password || url.search || url.hash ||
        (url.pathname && url.pathname !== "/")) return undefined;
    return url.origin;
  } catch {
    return undefined;
  }
}

export async function verifyClassEligibility<T extends RankerCandidate>(
  classUrl: string | undefined,
  input: PublicOfferSearch,
  offers: readonly T[],
  fields: readonly RankingFields[],
  options: ClassEligibilityOptions = {},
): Promise<ReadonlyMap<string, OfferEligibilityFact> | undefined> {
  const base = parseClassOrigin(classUrl);
  if (!base || !canonicalId(input.branchId) || !offers.length || offers.length > 60 || offers.length !== fields.length) {
    return undefined;
  }
  const seenRequest = new Set<string>();
  const requestOffers: { courseId: string; packageId: string }[] = [];
  for (let i = 0; i < offers.length; i++) {
    const offer = offers[i];
    const field = fields[i];
    if (!canonicalId(offer.courseId) || !canonicalId(offer.packageId) ||
        field.courseId !== offer.courseId || field.packageId !== offer.packageId ||
        seenRequest.has(offer.packageId) ||
        !Number.isSafeInteger(offer.sessionCount) || (offer.sessionCount ?? 0) <= 0 ||
        !Array.isArray(offer.deliveryModes) || !offer.deliveryModes.length) {
      return undefined;
    }
    seenRequest.add(offer.packageId);
    requestOffers.push({ courseId: offer.courseId, packageId: offer.packageId });
  }

  const timeoutMs = options.timeoutMs ?? DEFAULT_CLASS_ELIGIBILITY_TIMEOUT_MS;
  const maxAgeMs = options.maxAgeMs ?? DEFAULT_MAX_ELIGIBILITY_AGE_MS;
  const maxFutureSkewMs = options.maxFutureSkewMs ?? DEFAULT_MAX_CLOCK_SKEW_MS;
  const now = options.now ?? Date.now;

  try {
    const response = await fetch(`${base}/internal/classes/registration-eligibility`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "cache-control": "no-store",
      },
      redirect: "error",
      signal: AbortSignal.timeout(timeoutMs),
      body: JSON.stringify({
        branchId: input.branchId,
        ...(input.mode ? { mode: input.mode } : {}),
        offers: requestOffers,
      }),
    });
    if (response.status !== 200) return undefined;
    const parsed = Envelope.safeParse(await response.json());
    if (!parsed.success) return undefined;
    const { data } = parsed.data;

    const serverTimeMs = Date.parse(data.serverTime);
    const nowMs = now();
    if (!Number.isFinite(serverTimeMs) || !Number.isFinite(nowMs) ||
        nowMs - serverTimeMs > maxAgeMs || serverTimeMs - nowMs > maxFutureSkewMs) {
      return undefined;
    }
    if (data.branchId !== input.branchId ||
        (data.mode ?? undefined) !== (input.mode ?? undefined) ||
        data.offers.length !== offers.length) {
      return undefined;
    }

    const byPackage = new Map<string, (typeof data.offers)[number]>();
    for (const entry of data.offers) {
      if (byPackage.has(entry.packageId)) return undefined;
      byPackage.set(entry.packageId, entry);
    }

    const facts = new Map<string, OfferEligibilityFact>();
    for (let i = 0; i < offers.length; i++) {
      const offer = offers[i];
      const field = fields[i];
      const entry = byPackage.get(offer.packageId);
      if (!entry || entry.courseId !== offer.courseId || entry.branchId !== input.branchId) {
        return undefined;
      }

      const seenClasses = new Set<string>();
      for (const cls of entry.classes) {
        if (seenClasses.has(cls.classId) ||
            cls.packageId !== offer.packageId ||
            cls.courseId !== offer.courseId ||
            cls.branchId !== input.branchId ||
            (input.mode && cls.mode !== input.mode) ||
            cls.availableSeats > cls.capacity ||
            cls.registerable !== isClassCandidateRegisterable(cls, serverTimeMs)) {
          return undefined;
        }
        seenClasses.add(cls.classId);
      }
      if (entry.registerable !== entry.classes.some(cls => cls.registerable)) {
        return undefined;
      }

      const eligible = entry.classes.some(cls =>
        cls.registerable === true &&
        isClassCandidateRegisterable(cls, nowMs) &&
        cls.sessionCount === offer.sessionCount &&
        offer.deliveryModes.includes(cls.mode) &&
        (!input.mode || cls.mode === input.mode) &&
        (typeof field.self_study !== "boolean" || cls.selfPaced === field.self_study),
      );

      facts.set(offer.packageId, Object.freeze({
        courseId: offer.courseId,
        packageId: offer.packageId,
        branchId: input.branchId,
        available: eligible,
        scheduleFits: eligible,
        funnelReady: eligible,
      }));
    }
    return facts;
  } catch {
    return undefined;
  }
}

export function createClassEligibilityLookup(
  classUrl: string | undefined,
  options: ClassEligibilityOptions = {},
): ClassEligibilityLookup {
  return (input, offers, fields) => verifyClassEligibility(classUrl, input, offers, fields, options);
}
