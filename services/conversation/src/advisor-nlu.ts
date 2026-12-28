import { fold } from "./learner.js";
import { redact } from "./privacy.js";
import type { ModelRuntimeTracker } from "@spacex/ml-runtime";

// Supplied at service construction only.
export type AdvisorNlu = {
  dataset: "synthetic" | "live";
  mode: "off" | "shadow" | "on";
  allowProduction?: boolean;
  tracker?: ModelRuntimeTracker;
  predict: (text: string) => {
    intent: string;
    rawIntent: string;
    rawIntentConfidence: number;
    handoffGuard: string;
    slots: readonly { type: string; startToken: number; endToken: number }[];
  } | null;
};

// Only propose a missing goal. Never decide handoff, costs, mode or schedule.
export function missingGoal(stage: AdvisorNlu | undefined, input: string, intent: string) {
  if (!stage || (stage.mode !== "shadow" && stage.mode !== "on") || !["search", "roadmap"].includes(intent)) return;
  const isProdAllowed = stage.allowProduction === true;
  if (!isProdAllowed && (process.env.NODE_ENV !== "test" || stage.dataset !== "synthetic")) return;
  return scoreGoal(stage, input, intent, stage.tracker);
}

// Shared exact checks; callers must establish their own scope before invoking this.
function scoreGoal(stage: Pick<AdvisorNlu, "mode" | "predict" | "allowProduction">, input: string, intent: string, tracker?: ModelRuntimeTracker) {
  if (!input.trim() || input.length > 400) {
    tracker?.recordIneligible("INVALID_LENGTH");
    return;
  }
  const text = redact(input).normalize("NFC");
  // Protect the accented noun before folding would collapse both dung and đừng.
  const guardText = fold(text.replace(/\bnội\s+dung\b/giu, " ").replace(/\bsố\s+không\b/giu, " "));
  if (text.length > 400 || /[[\]"\u2018\u2019\u201c\u201d`'@]|\d{6}/.test(text) ||
      /\b(khong|ko|chua|dung|khoi|tu choi|ngoai tru|hoac|hay|nhan vien|tu van vien|nguoi that|nguoi ho tro)\b/.test(guardText)) {
    tracker?.recordIneligible("GUARDRAIL_BLOCKED");
    return;
  }
  const start = performance.now();
  try {
    const result = stage.predict(text);
    const elapsed = performance.now() - start;
    if (!result) { tracker?.recordFallback("EMPTY_PREDICTION", elapsed); return; }
    if (elapsed >= 80) { tracker?.recordFallback("TIMEOUT_80MS", elapsed); return; }
    if (stage.mode === "shadow") {
      // Compare intent only. Never return even a high-confidence shadow goal.
      tracker?.recordShadow(elapsed, result.intent !== intent);
      return;
    }
    if (stage.mode !== "on") return;
    if (result.handoffGuard !== "none") { tracker?.recordFallback("HANDOFF_GUARD", elapsed); return; }
    if (!Number.isFinite(result.rawIntentConfidence) || result.rawIntentConfidence < 0.95 || result.rawIntentConfidence > 1) {
      tracker?.recordFallback("LOW_CONFIDENCE", elapsed);
      return;
    }
    if (result.intent !== intent || result.rawIntent !== intent) {
      tracker?.recordFallback("INTENT_MISMATCH", elapsed);
      return;
    }
    const goalSlots = result.slots.filter(s => s.type === "GOAL");
    const validSlots = stage.allowProduction === true
      ? goalSlots.length === 1
      : result.slots.length === 1 && goalSlots.length === 1;
    if (!validSlots) { tracker?.recordFallback("AMBIGUOUS_OR_NO_GOAL_SLOT", elapsed); return; }
    const goalSlot = goalSlots[0];
    const words = text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
    const { startToken, endToken } = goalSlot;
    if (!Number.isInteger(startToken) || !Number.isInteger(endToken) ||
        startToken < 0 || endToken <= startToken || endToken > words.length || words.length > 80) {
      tracker?.recordFallback("INVALID_SLOT_SPAN", elapsed);
      return;
    }
    const topic = fold(words.slice(startToken, endToken).join(" "));
    if (topic.length >= 2 && topic.length <= 80 && /\p{L}/u.test(topic)) {
      tracker?.recordApplied(elapsed);
      return topic;
    }
    tracker?.recordFallback("EMPTY_TOPIC", elapsed);
  } catch {
    tracker?.recordError("INFERENCE_EXCEPTION", performance.now() - start);
    // Unavailable or malformed predictors leave the rule profile intact.
  }
}

// Ordinary public WEB_CHAT beta. The entire input must be one known public
// curriculum question. Reconstruct the model input from constants; never feed
// raw text/turns, user IDs, negations, mixed queries, or arbitrary token tails.
const publicTopics = ["Python", "Excel", "SQL", "Power BI"] as const;
export type PublicCatalogNluBeta = Readonly<{ suggest: (text: string) => string | undefined }>;
export function createPublicCatalogNluBeta(predict: AdvisorNlu["predict"], tracker?: ModelRuntimeTracker): PublicCatalogNluBeta {
  const questions = publicTopics.map(topic => ({
    topic,
    question: `Bắt đầu từ số không thì nên học ${topic} theo lộ trình nào?`,
  }));
  return Object.freeze({ suggest(input: string) {
    if (typeof input !== "string" || input.length > 100) return;
    const match = questions.find(x => input.normalize("NFC").trim().toLowerCase() === x.question.toLowerCase());
    if (!match) return;
    const goal = scoreGoal({ mode: "on", predict }, match.question, "roadmap", tracker);
    return goal === fold(match.topic) ? match.topic : undefined;
  } });
}