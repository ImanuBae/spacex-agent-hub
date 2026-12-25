import { randomUUID } from "node:crypto";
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
  secret?: string;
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
  if (!base || input.codes || !input.query.trim() || typeof options.secret !== "string" || Buffer.byteLength(options.secret) < 32 || !canonicalId(input.branchId) || !offers.length || offers.length > 60 || offers.length !== fields.length) {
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
        typeof field.self_study !== "boolean" || offer.sellable !== true || !Number.isSafeInteger(offer.priceVnd) || offer.priceVnd <= 0 ||
        (input.budget && (input.budget.exclusive ? offer.priceVnd >= input.budget.ceiling : offer.priceVnd > input.budget.ceiling)) ||
        !Array.isArray(field.branch_ids) || field.branch_ids.some(id=>!canonicalId(id)) ||
        (field.branch_ids.length>0&&!field.branch_ids.includes(input.branchId)) ||
        offer.learning?.requires?.length || offer.learning?.prerequisites?.length ||
        !Number.isSafeInteger(offer.sessionCount) || (offer.sessionCount ?? 0) <= 0 ||
        !Array.isArray(offer.deliveryModes) || !offer.deliveryModes.length || offer.deliveryModes.some(m=>m!=="online"&&m!=="onsite") || (input.mode&&!offer.deliveryModes.includes(input.mode))) {
      return undefined;
    }
    seenRequest.add(offer.packageId);
    requestOffers.push({ courseId: offer.courseId, packageId: offer.packageId });
  }

  const timeoutMs = options.timeoutMs ?? DEFAULT_CLASS_ELIGIBILITY_TIMEOUT_MS;
  const maxAgeMs = options.maxAgeMs ?? DEFAULT_MAX_ELIGIBILITY_AGE_MS;
  const maxFutureSkewMs = options.maxFutureSkewMs ?? DEFAULT_MAX_CLOCK_SKEW_MS;
  const now = options.now ?? Date.now;
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs <= 0 || timeoutMs > DEFAULT_CLASS_ELIGIBILITY_TIMEOUT_MS ||
      !Number.isSafeInteger(maxAgeMs) || maxAgeMs <= 0 || maxAgeMs > DEFAULT_MAX_ELIGIBILITY_AGE_MS ||
      !Number.isSafeInteger(maxFutureSkewMs) || maxFutureSkewMs < 0 || maxFutureSkewMs > DEFAULT_MAX_CLOCK_SKEW_MS) return undefined;
  const requestId = randomUUID();

  try {
    const response = await fetch(`${base}/internal/classes/registration-eligibility`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "cache-control": "no-store",
        "x-class-eligibility-secret": options.secret,
      },
      redirect: "error",
      signal: AbortSignal.timeout(timeoutMs),
      body: JSON.stringify({
        requestId,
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
        nowMs - serverTimeMs >= maxAgeMs || serverTimeMs - nowMs > maxFutureSkewMs) {
      return undefined;
    }
    if (data.requestId !== requestId || data.branchId !== input.branchId ||
        (data.mode ?? undefined) !== (input.mode ?? undefined) ||
        data.offers.length !== offers.length) {
      return undefined;
    }

    const facts = new Map<string, OfferEligibilityFact>();
    const seenClasses = new Set<string>();
    for (let i = 0; i < offers.length; i++) {
      const offer = offers[i];
      const field = fields[i];
      const entry = data.offers[i];
      if (!entry || entry.packageId !== offer.packageId || entry.courseId !== offer.courseId || entry.branchId !== input.branchId) {
        return undefined;
      }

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

      const eligibleClasses = entry.classes.filter(cls =>
        cls.registerable === true &&
        isClassCandidateRegisterable(cls, Math.max(nowMs, serverTimeMs)) &&
        cls.sessionCount === offer.sessionCount &&
        offer.deliveryModes.includes(cls.mode) &&
        (!input.mode || cls.mode === input.mode) &&
        cls.selfPaced === field.self_study,
      );

      const eligible = eligibleClasses.length > 0;
      const deadline = eligible ? Math.max(...eligibleClasses.map(cls => Date.parse(cls.registrationClosesAt))) : nowMs;
      const validUntilMs = Math.min(Math.min(serverTimeMs, nowMs) + maxAgeMs, deadline - Math.max(0, serverTimeMs - nowMs));
      facts.set(offer.packageId, Object.freeze({
        verifiedAtMs: nowMs, validUntilMs,
        courseId: offer.courseId,
        packageId: offer.packageId,
        branchId: input.branchId,
        available: eligible,
        scheduleFits: eligible,
        // Class-local readiness only; never a booking, quote or Enrollment authorization.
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
