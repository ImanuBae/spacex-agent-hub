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
