// Synthetic M2 scorer. Artifact verification and authorization belong to the caller.
const schema = "m2-offline-exploration-v1";
const MAX_HISTORY = 64;
type Row = Record<string, unknown>;
type Bkt = { initial: number; learn: number; slip: number; guess: number };
type Item = { skill: string; difficulty: number };

function object(value: unknown): Row {
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      (Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null))
    throw new Error("Invalid M2 object");
  return value as Row;
}

function exact(value: unknown, fields: readonly string[]): Row {
  const row = object(value);
  if (Object.keys(row).length !== fields.length || fields.some(key => !Object.hasOwn(row, key)))
    throw new Error("Invalid M2 fields");
  return row;
}

function finite(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new Error("Invalid M2 number");
  return value;
}

function probability(value: unknown, limit = 1): number {
  const number = finite(value);
  if (number < 0 || number > limit) throw new Error("M2 probability outside bounds");
  return number;
}

function instant(value: unknown): number {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|\+00:00)$/.test(value)
      || value.startsWith("0000-")) throw new Error("Expected UTC M2 timestamp");
  const time = Date.parse(value);
  if (!Number.isFinite(time) || new Date(time).toISOString().slice(0, 19) !== value.slice(0, 19))
    throw new Error("Invalid M2 timestamp");
  return time;
}

function rasch(ability: number, difficulty: number): number {
  const logit = ability - difficulty;
  if (logit >= 0) return 1 / (1 + Math.exp(-logit));
  const positive = Math.exp(logit);
  return positive / (1 + positive);
}

function updateMastery(prior: number, correct: boolean, p: Bkt): number {
  const known = prior * (correct ? 1 - p.slip : p.slip);
  const novice = (1 - prior) * (correct ? p.guess : 1 - p.guess);
  const evidence = known + novice;
  if (evidence === 0) throw new Error("Impossible response under M2 parameters");
  const posterior = known / evidence;
  return probability(posterior + (1 - posterior) * p.learn);
}

export function compileSyntheticKnowledgeTracing(weights: unknown) {
  const raw = exact(weights, ["dataset", "schema", "seed", "bkt", "rasch_item_difficulty"]);
  if (raw.dataset !== "synthetic" || raw.schema !== schema || typeof raw.seed !== "number" ||
      !Number.isSafeInteger(raw.seed) || raw.seed < 0) throw new Error("Unsupported synthetic M2 weights");

  const params = new Map<string, Bkt>();
  const skills = Object.entries(object(raw.bkt));
  if (skills.length < 1 || skills.length > 64) throw new Error("M2 skills outside bounds");
  for (const [skill, input] of skills) {
    if (!/^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*){1,8}$/.test(skill) || skill.length > 80)
      throw new Error("Invalid M2 skill");
    const row = exact(input, ["initial", "learn", "slip", "guess", "fit_log_likelihood"]);
    if (finite(row.fit_log_likelihood) > 0) throw new Error("Invalid M2 fit metadata");
    params.set(skill, { initial: probability(row.initial), learn: probability(row.learn),
      slip: probability(row.slip, 0.30), guess: probability(row.guess, 0.35) });
  }
  const items = new Map<string, Item>();
  const difficulties = Object.entries(object(raw.rasch_item_difficulty));
  if (difficulties.length < 1 || difficulties.length > 512) throw new Error("M2 items outside bounds");
  const withItems = new Set<string>();
  for (const [id, input] of difficulties) {
    const match = /^synthetic-(.+)-[1-9][0-9]{0,3}$/.exec(id), skill = match?.[1];
    if (!skill || !params.has(skill)) throw new Error("Unknown synthetic M2 item skill");
    items.set(id, { skill, difficulty: finite(input) });
    withItems.add(skill);
  }
  if (withItems.size !== params.size) throw new Error("Missing synthetic M2 item");

  function forSkill(id: unknown, skill: string) {
    const item = typeof id === "string" ? items.get(id) : undefined;
    // Don't guess a neutral difficulty for a missing or cross-skill item.
    if (!item || item.skill !== skill) throw new Error("Unknown or incompatible M2 item");
    return item;
  }

  // One skill's past-only history; no current correctness, account ID, progress, or persistence.
  return (request: unknown) => {
    const input = exact(request, ["dataset", "skillId", "questionId", "at", "history"]);
    const skill = input.skillId;
    const p = typeof skill === "string" ? params.get(skill) : undefined;
    if (input.dataset !== "synthetic" || typeof skill !== "string" || !p ||
        !Array.isArray(input.history) || input.history.length > MAX_HISTORY)
      throw new Error("Invalid synthetic M2 input");
    const target = forSkill(input.questionId, skill), at = instant(input.at);
    let mastery = p.initial, ability = 0, last = -Infinity;
    const past: { correct: boolean; difficulty: number }[] = [];
    for (const event of input.history) {
      const row = exact(event, ["questionId", "correct", "at"]);
      const time = instant(row.at), item = forSkill(row.questionId, skill);
      if (typeof row.correct !== "boolean" || time <= last || time >= at)
        throw new Error("M2 history must be strictly ordered before prediction");
      last = time;
      mastery = updateMastery(mastery, row.correct, p);
      past.push({ correct: row.correct, difficulty: item.difficulty });
      // The exploratory evaluator runs four regularized Newton steps after each past response.
      for (let step = 0; step < 4; step++) {
        let gradient = -ability, curvature = 1;
        for (const observation of past) {
          const estimate = rasch(ability, observation.difficulty);
          gradient += Number(observation.correct) - estimate;
          curvature += estimate * (1 - estimate);
        }
        ability += Math.max(-1.5, Math.min(1.5, gradient / curvature));
      }
    }
    return { mastery, bkt: probability(mastery * (1 - p.slip) + (1 - mastery) * p.guess),
      rasch: probability(rasch(ability, target.difficulty)),
      raschItemOnly: probability(rasch(0, target.difficulty)) };
  };
}

// Performance factors transfer across skill names, without assigning unknown skills to Python items.
export function compileSkillPfa(weights: unknown) {
  const w = exact(weights, ["bias", "coefficients"]);
  const bias = finite(w.bias);
  if (!Array.isArray(w.coefficients) || w.coefficients.length !== 4) throw new Error("Invalid PFA width");
  const coefficients = Array.from(w.coefficients, finite);
  if (coefficients.some((v,i) => i % 2 ? v >= 0 : v <= 0)) throw new Error("Invalid PFA direction");
  return ({ targetSkill, at, history }: { targetSkill: string; at: string; history: readonly RaschV2HistoryEvent[] }) => {
    if (!targetSkill.trim() || !Array.isArray(history) || !history.length || history.length > MAX_HISTORY)
      throw new Error("Invalid PFA history");
    const cutoff = instant(at);
    const counts = [0, 0, 0, 0];
    for (const e of history) {
      if (!e.skill.trim() || typeof e.correct !== "boolean" || instant(e.at) >= cutoff)
        throw new Error("Only prior graded history allowed");
      counts[(e.skill === targetSkill ? 0 : 2) + Number(!e.correct)]++;
    }
    const ability = coefficients.reduce((sum, v, i) => sum + v * Math.log1p(counts[i]), bias);
    return { mastery: sigmoid(ability), ability, observations: history.length };
  };
}

// Verified M2 Rasch v2 scorer matching m2-rasch-dev-exploration-v2 artifact weights.
const RASCH_V2_SKILLS = ["python.list.index", "python.condition", "python.csv"] as const;
const RASCH_V2_ITEMS = RASCH_V2_SKILLS.flatMap(skill => [1, 2, 3, 4].map(i => ({ id: `synthetic-${skill}-${i}`, skill })));
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const sigmoid = (logit: number) => {
  if (logit >= 0) return 1 / (1 + Math.exp(-logit));
  const s = Math.exp(logit);
  return s / (1 + s);
};

export type RaschV2HistoryEvent = Readonly<{
  skill: string;
  correct: boolean;
  at: string;
  questionIndex?: number;
}>;

export function compileKnowledgeTracingRaschV2(weights: unknown) {
  const w = exact(weights, ["dataset", "enable", "schema", "item_order", "other_weight", "prior", "ridge"]);
  const order = w.item_order;
  if (w.schema !== "m2-rasch-dev-exploration-v2" ||
      !Array.isArray(order) || order.length !== RASCH_V2_ITEMS.length ||
      RASCH_V2_ITEMS.some((v, i) => v.id !== order[i])) {
    throw new Error("Incompatible M2 Rasch v2 schema");
  }
  const ridge = finite(w.ridge);
  const otherWeight = finite(w.other_weight);
  if (ridge <= 0 || otherWeight < 0 || otherWeight > 1) throw new Error("Invalid M2 Rasch v2 hyperparameters");
  const prior = exact(w.prior, ["gap", "items", "progression"]);
  if (!Array.isArray(prior.items) || prior.items.length !== RASCH_V2_ITEMS.length) {
    throw new Error("Invalid M2 Rasch v2 item prior");
  }
  const intercepts = prior.items.map(finite);
  const progression = finite(prior.progression);
  const gap = finite(prior.gap);

  const bySkill = new Map<string, number[]>();
  RASCH_V2_ITEMS.forEach((item, i) => {
    const list = bySkill.get(item.skill) ?? [];
    list.push(intercepts[i]);
    bySkill.set(item.skill, list);
  });

  // Map arbitrary domain skills cleanly into one of the trained Rasch v2 skill buckets.
  const bucketForSkill = (rawSkill: string) => {
    const s = rawSkill.toLowerCase();
    if (s.includes("csv") || s.includes("file") || s.includes("data") || s.includes("pandas")) return "python.csv";
    if (s.includes("cond") || s.includes("if") || s.includes("branch") || s.includes("loop") || s.includes("logic")) return "python.condition";
    if (s.includes("list") || s.includes("index") || s.includes("array") || s.includes("string")) return "python.list.index";
    // Deterministic hash bucket so unknown skills still receive calibrated Rasch priors.
    let h = 0;
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    return RASCH_V2_SKILLS[h % RASCH_V2_SKILLS.length];
  };

  const interceptFor = (bucket: string, questionIndex = 0) => {
    const list = bySkill.get(bucket)!;
    const idx = clamp(Math.floor(Math.abs(questionIndex)), 0, list.length - 1);
    return list[idx];
  };

  return (request: { targetSkill: string; at: string; history: readonly RaschV2HistoryEvent[]; targetQuestionIndex?: number }) => {
    if (!Array.isArray(request.history) || request.history.length === 0 || request.history.length > MAX_HISTORY) {
      throw new Error("Invalid M2 Rasch v2 history length");
    }
    const at = instant(request.at);
    const targetBucket = bucketForSkill(request.targetSkill);
    const targetIntercept = interceptFor(targetBucket, request.targetQuestionIndex ?? 1);
    const events = request.history.map((e, idx) => {
      const time = instant(e.at);
      if (typeof e.correct !== "boolean" || time >= at) throw new Error("Only prior graded history allowed");
      const bucket = bucketForSkill(e.skill);
      return {
        time,
        bucket,
        intercept: interceptFor(bucket, e.questionIndex ?? (idx % 4)),
        correct: e.correct,
      };
    }).sort((a, b) => a.time - b.time || a.bucket.localeCompare(b.bucket));

    const observations: { bias: number; answer: number; weight: number }[] = [];
    let rounds = 0;
    let first: number | undefined;
    const bias = (intercept: number, time: number) => {
      const days = first === undefined ? 0 : (time - first) / 86_400_000;
      return intercept + progression * Math.min(1, rounds / 11) + gap * clamp((days - 3 * rounds) / 14, -2, 2);
    };

    for (let i = 0; i < events.length;) {
      const time = events[i].time;
      let j = i;
      const seen = new Set<string>();
      while (j < events.length && events[j].time === time) {
        const ev = events[j++];
        const isTarget = ev.bucket === targetBucket;
        // Multiple attempts on the same bucket in the same second stay bounded without throwing.
        if (seen.has(ev.bucket)) continue;
        seen.add(ev.bucket);
        observations.push({
          bias: bias(ev.intercept, time),
          answer: Number(ev.correct),
          weight: isTarget ? 1 : otherWeight,
        });
      }
      if (first === undefined) first = time;
      rounds += 1;
      i = j;
    }

    let ability = 0;
    for (let step = 0; step < 6; step++) {
      let grad = -ridge * ability;
      let curv = ridge;
      for (const o of observations) {
        const value = sigmoid(o.bias + ability);
        grad += o.weight * (o.answer - value);
        curv += o.weight * value * (1 - value);
      }
      ability += clamp(grad / curv, -1, 1);
    }
    const mastery = sigmoid(bias(targetIntercept, at) + ability);
    if (!Number.isFinite(mastery)) throw new Error("Non-finite M2 Rasch v2 output");
    return { mastery: clamp(mastery, 0.01, 0.99), ability, observations: observations.length };
  };
}
