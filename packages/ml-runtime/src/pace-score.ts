// Offline synthetic M3B replay only. No action selection or schedule/reminder mutation.
type RecordLike = Record<string, unknown>;
export type PaceScore = Readonly<{
  reward: number;
  completionRate: number;
  uniqueLessons: number;
  hideRate: number;
}>;

const SCHEMA = "m3b-offline-logistic-v1";
const MIN_STUDY_DAYS = 5;
const FEATURES = 15;
const object = (value: unknown): RecordLike | undefined =>
  value !== null && typeof value === "object" && !Array.isArray(value) ? value as RecordLike : undefined;
const numeric = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const count = (x: unknown): x is number => numeric(x) && Number.isSafeInteger(x) && x >= 0;
const rate = (x: unknown): x is number | null => x === null || (numeric(x) && x >= 0 && x <= 1);
const hour = (x: unknown): x is 8 | 14 | 20 => x === 8 || x === 14 || x === 20;
const pace = (x: unknown): x is -1 | 0 | 1 => x === -1 || x === 0 || x === 1;
const sigmoid = (value: number) => 1 / (1 + Math.exp(-Math.max(-35, Math.min(35, value))));

export function compileSyntheticPaceScorer(input: unknown): (context: unknown, action: unknown) => PaceScore | null {
  const artifact = object(input);
  if (!artifact || artifact.dataset !== "synthetic" || artifact.schema !== SCHEMA ||
      !count(artifact.seed) || !Array.isArray(artifact.weights) || artifact.weights.length !== 4)
    throw new Error("Invalid synthetic pace artifact");
  // Copy and validate every entry, including sparse in-memory arrays.
  const weights = Array.from(artifact.weights, row => {
    if (!Array.isArray(row) || row.length !== FEATURES) throw new Error("Invalid pace weight width");
    return Array.from(row, value => {
      if (!numeric(value)) throw new Error("Invalid pace weight");
      return value;
    });
  });

  return (context, action) => {
    const ctx = object(context);
    if (!ctx || !count(ctx.prior_valid_days) || ctx.prior_valid_days < MIN_STUDY_DAYS) return null;
    if (!Array.isArray(action) || action.length !== 2 || !pace(action[0]) || !hour(action[1])) return null;
    const [delta, reminder] = action;
    const { prior_rate, consecutive_under_target, outstanding_last_week, most_active_hour,
      prior_hide_rate, prior_later_rate } = ctx;
    if (!rate(prior_rate) || !count(consecutive_under_target) || !count(outstanding_last_week) ||
        (most_active_hour !== null && !hour(most_active_hour)) || !rate(prior_hide_rate) || !rate(prior_later_rate))
      return null;

    // Mirrors ml.pace.fit_bandit.feature and outcomes for this schema.
    const completion = prior_rate ?? .5;
    const fatigue = prior_hide_rate ?? 0;
    const same = Number(reminder === most_active_hour);
    const values = [1, completion, Math.min(ctx.prior_valid_days / 28, 1), consecutive_under_target / 7,
      outstanding_last_week / 21, fatigue, prior_later_rate ?? 0, Number(delta === -1),
      Number(delta === 1), Number(reminder === 8), Number(reminder === 14), same,
      fatigue * same, delta * (completion - .5), delta * same];
    const logits = weights.map(row => row.reduce((sum, w, i) => sum + w * values[i], 0));
    if (!logits.every(numeric)) return null;
    const [done, uniqueCapped, uniqueFraction, hide] = logits.map(sigmoid);
    return { reward: .5 * done + .5 * uniqueCapped - .75 * hide, completionRate: done,
      uniqueLessons: 21 * uniqueFraction, hideRate: hide };
  };
}
