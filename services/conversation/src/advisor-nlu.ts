import { fold } from "./learner.js";
import { redact } from "./privacy.js";

// Supplied at service construction only. No live artifact or consent gate is approved.
export type AdvisorNlu = {
  dataset: "synthetic";
  mode: "off" | "shadow" | "on";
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
  if (process.env.NODE_ENV !== "test" || stage?.dataset !== "synthetic" ||
      (stage.mode !== "shadow" && stage.mode !== "on") || !["search", "roadmap"].includes(intent)) return;
  return scoreGoal(stage, input, intent);
}

// Shared exact checks; callers must establish their own scope before invoking this.
function scoreGoal(stage: Pick<AdvisorNlu, "mode" | "predict">, input: string, intent: string) {
  if (!input.trim() || input.length > 400) return;
  const text = redact(input).normalize("NFC");
  // Protect the accented noun before folding would collapse both dung and đừng.
  const guardText = fold(text.replace(/\bnội\s+dung\b/giu, " ").replace(/\bsố\s+không\b/giu, " "));
  if (text.length > 400 || /[[\]"\u2018\u2019\u201c\u201d`'@]|\d{6}/.test(text) ||
      /\b(khong|ko|chua|dung|khoi|tu choi|ngoai tru|hoac|hay|nhan vien|tu van vien|nguoi that|nguoi ho tro)\b/.test(guardText)) return;
  try {
    const start = performance.now();
    const result = stage.predict(text);
    if (!result || performance.now() - start >= 80 || stage.mode !== "on" ||
        result.intent !== intent || result.rawIntent !== intent || result.handoffGuard !== "none" ||
        !Number.isFinite(result.rawIntentConfidence) || result.rawIntentConfidence < 0.95 ||
        result.rawIntentConfidence > 1 || result.slots.length !== 1) return;
    const { type, startToken, endToken } = result.slots[0];
    const words = text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
    if (type !== "GOAL" || !Number.isInteger(startToken) || !Number.isInteger(endToken) ||
        startToken < 0 || endToken <= startToken || endToken > words.length || words.length > 80) return;
    const topic = fold(words.slice(startToken, endToken).join(" "));
    if (topic.length >= 2 && topic.length <= 80 && /\p{L}/u.test(topic)) return topic;
  } catch {
    // Unavailable or malformed predictors leave the rule profile intact.
  }
}

// Ordinary public WEB_CHAT beta. The entire input must be one known public
// curriculum question. Reconstruct the model input from constants; never feed
// raw text/turns, user IDs, negations, mixed queries, or arbitrary token tails.
const publicTopics = ["Python", "Excel", "SQL", "Power BI"] as const;
export type PublicCatalogNluBeta = Readonly<{ suggest: (text: string) => string | undefined }>;
export function createPublicCatalogNluBeta(predict: AdvisorNlu["predict"]): PublicCatalogNluBeta {
  const questions = publicTopics.map(topic => ({
    topic,
    question: `Bắt đầu từ số không thì nên học ${topic} theo lộ trình nào?`,
  }));
  return Object.freeze({ suggest(input: string) {
    if (typeof input !== "string" || input.length > 100) return;
    const match = questions.find(x => input.normalize("NFC").trim().toLowerCase() === x.question.toLowerCase());
    if (!match) return;
    const goal = scoreGoal({ mode: "on", predict }, match.question, "roadmap");
    return goal === fold(match.topic) ? match.topic : undefined;
  } });
}