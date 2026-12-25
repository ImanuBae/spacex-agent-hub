import type { StudyGuidance, StudyItem, StudySuggestion, StudyView } from "@spacex/contracts";
import { isVerifiedArtifact, parseModelMode, runModel, type JsonArtifact, type ModelMode, type ModelName,
  type compileSyntheticKnowledgeTracing, type compileSyntheticPaceScorer, type compileSyntheticDurationSecondsArtifact } from "@spacex/ml-runtime";
import type { State } from "./study-days.js";
import { currentStudyReview } from "./study-rules.js";
import { valid } from "./study-schedule.js";

// Optional server dependency for isolated synthetic request tests only. No live issuer or
// artifact is installed. Neither flags, StudyGrant, nor the plan's dataset convey ML consent.
type Candidate<T> = { mode?: ModelMode; artifact: JsonArtifact<T> };
export type StudyModels = {
  dataset: "synthetic";
  account: string; planId: string; version: number; courseId: string; enrollmentId: string;
  branchId: string; classId: string; curriculum: number;
  m2?: Candidate<ReturnType<typeof compileSyntheticKnowledgeTracing>> & {
    lessonId: string; skill: string; questionId: string;
    history: { questionId: string; at: string; correct: boolean }[];
  };
  m3a?: Candidate<ReturnType<typeof compileSyntheticDurationSecondsArtifact>> & {
    lessons: Map<string, { words: number; attachments: number; difficulty: number }>;
  };
  m3b?: Candidate<ReturnType<typeof compileSyntheticPaceScorer>>;
};

function eligible<T>(candidate: Candidate<T>, name: ModelName, schema: string) {
  const { artifact } = candidate;
  if (parseModelMode(candidate.mode) === "off" || !isVerifiedArtifact(artifact)) return false;
  const { modelName, dataset, featureSchemaVersion, metrics: m } = artifact.manifest;
  if (modelName !== name || dataset !== "synthetic" || featureSchemaVersion !== schema) return false;
  if (name === "knowledge-tracing") return m.auc >= .72 && m.auc <= 1 && m.brier >= 0 && m.brier < m.baselineBrier;
  if (name === "duration-estimator") {
    const mae=m.auditPairedMaeMinutes, baseline=m.auditPairedMeanMaeMinutes, gain=m.auditPairedRelativeGain;
    return artifact.manifest.thresholds.minRelativeMaeGain === .2 && mae >= 0 && baseline > 0 && mae <= .8 * baseline &&
      Number.isFinite(gain) && Math.abs(gain - (1 - mae / baseline)) <= 1e-9;
  }
  return m.ipsGain > 0 && m.drGain > 0 && m.hideDelta <= 0 && m.uniqueDelta >= 0;
}

export async function studyGuidance(state: State, proposal: StudySuggestion | undefined,
  notice: StudyView["reminder"], models?: StudyModels): Promise<StudyGuidance | undefined> {
  const { plan, today, days } = state;
  if (!plan || plan.paused) return;
  const courses = state.courses.filter(c => plan.settings.courseIds.includes(c.id) &&
    (!c.expiresAt || Date.parse(c.expiresAt) > Date.now()));
  if (!courses.length || courses.length !== plan.settings.courseIds.length) return;
  const scoped = (i: StudyItem) => courses.some(c => i.courseId === c.id && i.curriculum === c.version &&
    i.enrollmentId === c.grant.enrollmentId && i.classId === c.grant.classId && i.branchId === c.grant.branchId &&
    c.lessons.some(l => l.id === i.lessonId));
  const current = days.at(-1);
  if (!current || current.day !== today || current.closed || current.paused || !valid(current).every(scoped)) return;
  const remaining = valid(current).filter(i => !i.done);
  const history = days.filter(d => d.closed && d.day < today && d.day >= plan.settings.start &&
    d.version === plan.version && valid(d).length && valid(d).every(scoped)).slice(-7);
  const items = history.flatMap(valid);
  const planned = items.length, done = items.filter(i => i.done).length;
  const guidance: StudyGuidance = {
    workload: { remainingLessons: remaining.length },
    pace: { validDays: history.length, planned, done, source: "rule" },
  };
  const videos = remaining.map(i => courses.find(c => c.id === i.courseId)?.videoSeconds?.get(i.lessonId));
  if (videos.length && videos.every((s): s is number => s !== undefined))
    guidance.workload.videoMinutes = Math.ceil(videos.reduce((n, s) => n + s, 0) / 60);
  if (proposal?.source === "rule" && proposal.version === plan.version) {
    if (proposal.kind === "pace" && proposal.limit) guidance.pace.suggestedLimit = proposal.limit;
    if (proposal.kind === "review" && proposal.review && currentStudyReview(courses, plan.settings.courseIds, proposal.review)) {
      const { courseId, lessonId, skill } = proposal.review;
      guidance.review = { courseId, lessonId, skill, source: "rule" };
    }
  }

  // There is no live ML_TRAINING / ML_SHADOW purpose, authenticated receipt or quality release.
  // Fail closed before consulting model inputs. Never write predictions or alter suggestion decisions.
  if (process.env.NODE_ENV !== "test" || !models || models.dataset !== "synthetic" || plan.dataset !== "synthetic" ||
      state.account !== models.account || plan.id !== models.planId || plan.version !== models.version || courses.length !== 1)
    return guidance;
  const [course] = courses, { grant } = course;
  if (course.id !== models.courseId || course.version !== models.curriculum || !grant.enrollmentId ||
      grant.enrollmentId !== models.enrollmentId || !grant.branchId || grant.branchId !== models.branchId ||
      !grant.classId || grant.classId !== models.classId) return guidance;
  const { m2, m3a, m3b } = models;
  const review = guidance.review;
  if (review && m2 && eligible(m2, "knowledge-tracing", "m2-offline-exploration-v1") &&
      m2.lessonId === review.lessonId && m2.skill === review.skill && m2.history.length >= 2) {
    const mastery = await runModel({
      mode: parseModelMode(m2.mode), artifact: m2.artifact, dataset: "synthetic",
      input: { dataset: "synthetic", skillId: review.skill, questionId: m2.questionId, history: m2.history, at: new Date().toISOString() },
      predict: (input, score) => score(input).mastery, fallback: () => undefined,
      accept: (value, manifest) => value !== undefined && value >= 0 && value < manifest.thresholds.review,
    });
    if (mastery !== undefined) guidance.review = { ...review, mastery, source: "model" };
  }
  if (m3a && remaining.length && remaining.length <= 30 && eligible(m3a, "duration-estimator", "m3a-offline-duration-v1")) {
    const seconds = await runModel({
      mode: parseModelMode(m3a.mode), artifact: m3a.artifact, dataset: "synthetic",
      input: remaining.map((i, index) => {
        const meta = m3a.lessons.get(i.lessonId);
        const lesson = course.lessons.find(l => l.id === i.lessonId);
        // Client-reported activity is not finalized active time. Both past features stay absent.
        return meta && [videos[index] ?? 0, Number(!!videos[index]), meta.words, meta.attachments,
          meta.difficulty, lesson?.skills?.length ?? 0, 0, 0];
      }),
      predict: (features, score) => features.reduce((sum, row) => {
        const value = row && score(row);
        if (!value || value < 1 || value > 86400) throw Error("Missing or invalid duration");
        return sum + value;
      }, 0),
      fallback: () => undefined, accept: value => value !== undefined && Number.isFinite(value) && value > 0,
    });
    if (seconds !== undefined) guidance.workload.estimatedMinutes = Math.ceil(seconds / 60);
  }
  if (m3b && history.length >= 5 && remaining.length && plan.settings.reminder && (notice === "due" || notice === "last") &&
      eligible(m3b, "pace-reminder-bandit", "m3b-offline-logistic-v1")) {
    const hours = [8, 14, 20];
    const active = hours.find(h => plan.settings.reminder === String(h).padStart(2, "0") + ":00");
    if (!active) return guidance;
    const under = history.slice().reverse().findIndex(day => valid(day).every(i => i.done));
    const input = { prior_valid_days: history.length, prior_rate: done / planned, outstanding_last_week: planned - done,
      consecutive_under_target: under < 0 ? history.length : under, most_active_hour: null, prior_hide_rate: null, prior_later_rate: null };
    // Keep the learner's current pace unless an existing rule already proposes a one-step change.
    const delta = (guidance.pace.suggestedLimit ?? plan.settings.limit) - plan.settings.limit;
    if (Math.abs(delta) > 1) return guidance;
    const hour = await runModel({
      mode: parseModelMode(m3b.mode), artifact: m3b.artifact, dataset: "synthetic", input,
      predict: (context, score) => {
        const baseline = score(context, [0, active]);
        if (!baseline) return;
        let best = baseline, result: number | undefined;
        for (const h of hours) {
          const value = score(context, [delta, h]);
          if (value && value.reward > best.reward && value.hideRate <= baseline.hideRate && value.uniqueLessons >= baseline.uniqueLessons) {
            best = value; result = h;
          }
        }
        return result;
      },
      fallback: () => undefined, accept: value => value !== undefined && hours.includes(value),
    });
    if (hour && hour !== active) guidance.suggestedReminder = String(hour).padStart(2, "0") + ":00";
    if (hour && delta) guidance.pace.source = "model";
  }
  return guidance;
}
