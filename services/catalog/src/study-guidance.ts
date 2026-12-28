import type { Pool } from "pg";
import type { StudyGuidance, StudyItem, StudySuggestion, StudyView } from "@spacex/contracts";
import { isVerifiedArtifact, parseModelMode, runModel, type JsonArtifact, type ModelMode, type ModelName,
  type compileSyntheticKnowledgeTracing, type compileSyntheticPaceScorer, type compileSyntheticDurationSecondsArtifact } from "@spacex/ml-runtime";
import type { State } from "./study-days.js";
import { currentStudyReview, mappedStudyReviewLesson } from "./study-rules.js";
import { shift, valid } from "./study-schedule.js";
import { checkCrmMlConsent, completionHour, isKnownM2Skill, loadLearnerQuizHistoryForM2, type LiveCatalogModels } from "./live-ml.js";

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

const clampDelta = (value: number) => Math.max(-1, Math.min(1, value));

export async function studyGuidance(state: State, proposal: StudySuggestion | undefined,
  notice: StudyView["reminder"], models?: StudyModels,
  liveModels?: LiveCatalogModels, pool?: Pool): Promise<StudyGuidance | undefined> {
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

  if (liveModels && pool && courses.length === 1) {
    const [course] = courses;
    const evaluate = async () => {
      const { grant } = course;
      let learnerId = grant.learnerId;
      if (!learnerId && grant.branchId) {
        try {
          const { rows: links } = await pool.query<{ learner_id: string }>(
            "SELECT learner_id FROM study_account_links WHERE account_id=$1 AND branch_id=$2 LIMIT 2",
            [state.account, grant.branchId],
          );
          if (links.length === 1) learnerId = links[0].learner_id;
        } catch {
          // Leave learnerId unset; trackers below record MISSING_ENROLLMENT_SCOPE honestly.
        }
      }
      if (!learnerId || !grant.branchId || !grant.enrollmentId || !grant.classId) {
        if (liveModels.m2Score && liveModels.m2Tracker.canEvaluate()) liveModels.m2Tracker.recordIneligible("MISSING_ENROLLMENT_SCOPE");
        if (liveModels.m3aScore && liveModels.m3aTracker.canEvaluate()) liveModels.m3aTracker.recordIneligible("MISSING_ENROLLMENT_SCOPE");
        if (liveModels.m3bScore && liveModels.m3bTracker.canEvaluate()) liveModels.m3bTracker.recordIneligible("MISSING_ENROLLMENT_SCOPE");
        return;
      }
      const scope = {
        personId: learnerId,
        branchId: grant.branchId,
        enrollmentId: grant.enrollmentId,
        classId: grant.classId,
      };
      // Each model checks its own scope and leaves the rule answer intact on failure.
      if (liveModels.m2Score && liveModels.m2Tracker.canEvaluate()) {
        const start = performance.now();
        try {
          const consent = await checkCrmMlConsent(liveModels, scope, "knowledge-tracing");
          if (!consent.allowed) {
            liveModels.m2Tracker.recordDenied(consent.reason);
          } else if (!grant.learnerId || !liveModels.m2HistoryAuthority) {
            // The current inferred link or a consent receipt cannot prove an old
            // quiz belongs to this run, nor validate its artifact item semantics.
            liveModels.m2Tracker.recordIneligible("M2_RUN_OR_QUESTION_MAPPING_UNVERIFIED");
          } else {
            const authority = liveModels.m2HistoryAuthority;
            const history = await loadLearnerQuizHistoryForM2(pool, {
              accountId: state.account, courseId: course.id, ...scope, curriculum: course.version,
            }, authority);
            const targetReview = guidance.review ?? (() => {
              const skillCounts = new Map<string, number>();
              for (const ev of history) skillCounts.set(ev.skill, (skillCounts.get(ev.skill) ?? 0) + 1);
              for (const [skill] of [...skillCounts].sort((a, b) => b[1] - a[1])) {
                const lesson = mappedStudyReviewLesson(course, skill);
                if (lesson) return { courseId: course.id, lessonId: lesson.id, skill, source: "rule" as const };
              }
            })();
            const targetQuestionIndex = targetReview ? authority.targetIndex(targetReview.skill) : undefined;
            if (!targetReview || !isKnownM2Skill(targetReview.skill) || history.length < 2 || targetQuestionIndex === undefined ||
                !Number.isInteger(targetQuestionIndex) || targetQuestionIndex < 0 || targetQuestionIndex > 3) {
              liveModels.m2Tracker.recordIneligible("INSUFFICIENT_QUIZ_HISTORY");
            } else {
              const result = liveModels.m2Score({
                targetSkill: targetReview.skill,
                targetQuestionIndex,
                at: new Date().toISOString(),
                history,
              });
              const elapsed = performance.now() - start;
              if (Number.isFinite(result.mastery) && result.mastery >= 0 && result.mastery <= 1 && elapsed < 80) {
                if (liveModels.m2Tracker.canRunLive()) {
                  guidance.review = { ...targetReview, mastery: result.mastery, source: "model" };
                  liveModels.m2Tracker.recordApplied(elapsed);
                } else {
                  liveModels.m2Tracker.recordShadow(elapsed, (result.mastery < .5) !== Boolean(guidance.review));
                }
              } else {
                liveModels.m2Tracker.recordFallback("M2_OUT_OF_RANGE_OR_TIMEOUT", elapsed);
              }
            }
          }
        } catch {
          liveModels.m2Tracker.recordError("M2_INFERENCE_EXCEPTION", performance.now() - start);
        }
      }
      // Estimate the complete workload only when published features are available.
      if (liveModels.m3aScore && liveModels.m3aTracker.canEvaluate()) {
        const start = performance.now();
        try {
          const consent = await checkCrmMlConsent(liveModels, scope, "duration-estimator");
          if (!consent.allowed) {
            liveModels.m3aTracker.recordDenied(consent.reason);
          } else if (!remaining.length || remaining.length > 30) {
            liveModels.m3aTracker.recordIneligible("NO_REMAINING_LESSONS_IN_RANGE");
          } else if (!course.lessonMeta || remaining.some(i => !course.lessonMeta!.has(i.lessonId))) {
            liveModels.m3aTracker.recordIneligible("UNPUBLISHED_OR_MISSING_LESSON_METADATA");
          } else {
            let totalSeconds = 0;
            for (let i = 0; i < remaining.length; i++) {
              const item = remaining[i];
              const lesson = course.lessons.find(l => l.id === item.lessonId);
              const videoSec = videos[i] ?? 0;
              const meta = course.lessonMeta?.get(item.lessonId);
              const value = liveModels.m3aScore([
                videoSec,
                videoSec > 0 ? 1 : 0,
                meta?.words ?? 0,
                meta?.links ?? 0,
                meta?.difficulty ?? 0,
                lesson?.skills?.length ?? 0,
                0,
                0,
              ]);
              if (!Number.isFinite(value) || value < 1 || value > 86_400) {
                throw new Error("Invalid M3a duration");
              }
              totalSeconds += value;
            }
            const elapsed = performance.now() - start;
            if (Number.isFinite(totalSeconds) && totalSeconds > 0 && elapsed < 80) {
              const minutes = Math.ceil(totalSeconds / 60);
              if (liveModels.m3aTracker.canRunLive()) {
                guidance.workload.estimatedMinutes = minutes;
                liveModels.m3aTracker.recordApplied(elapsed);
              } else {
                const baseline = guidance.workload.videoMinutes;
                liveModels.m3aTracker.recordShadow(elapsed, baseline === undefined ? undefined : baseline !== minutes);
              }
            } else {
              liveModels.m3aTracker.recordFallback("M3A_OUT_OF_RANGE_OR_TIMEOUT", elapsed);
            }
          }
        } catch {
          liveModels.m3aTracker.recordError("M3A_INFERENCE_EXCEPTION", performance.now() - start);
        }
      }
      // Compare hours at the same rule-selected pace. Never write the schedule.
      if (liveModels.m3bScore && liveModels.m3bTracker.canEvaluate()) {
        const start = performance.now();
        try {
          const consent = await checkCrmMlConsent(liveModels, scope, "pace-reminder-bandit");
          if (!consent.allowed) {
            liveModels.m3bTracker.recordDenied(consent.reason);
          } else {
            const hours = [8, 14, 20];
            const active = hours.find(h => plan.settings.reminder === String(h).padStart(2, "0") + ":00");
            const week = history.filter(d => d.day >= shift(today, -7));
            const scheduled = week.flatMap(valid);
            const completed = scheduled.filter(i => i.done);
            if (week.length < 5 || !scheduled.length || !remaining.length || !active) {
              liveModels.m3bTracker.recordIneligible("INSUFFICIENT_STUDY_DAYS_OR_REMINDER");
            } else {
              const under = week.slice().reverse().findIndex(day => valid(day).every(i => i.done));
              const hour = await completionHour(pool, state.account, course.id, plan.version, today, completed.map(i => i.id));
              const input = {
                prior_valid_days: week.length,
                prior_rate: completed.length / scheduled.length,
                outstanding_last_week: scheduled.length - completed.length,
                consecutive_under_target: under < 0 ? week.length : under,
                most_active_hour: hour,
                prior_hide_rate: null,
                prior_later_rate: null,
              };
              const delta = clampDelta((guidance.pace.suggestedLimit ?? plan.settings.limit) - plan.settings.limit);
              const baseline = liveModels.m3bScore(input, [delta, active]);
              if (!baseline) {
                liveModels.m3bTracker.recordFallback("M3B_BASELINE_EMPTY", performance.now() - start);
              } else {
                let best = baseline;
                let chosen: number | undefined;
                for (const h of hour === null ? [] : hours) {
                  const candidate = liveModels.m3bScore(input, [delta, h]);
                  if (candidate && candidate.reward > best.reward && candidate.hideRate <= baseline.hideRate && candidate.uniqueLessons >= baseline.uniqueLessons) {
                    best = candidate;
                    chosen = h;
                  }
                }
                const elapsed = performance.now() - start;
                if (elapsed < 80) {
                  if (liveModels.m3bTracker.canRunLive()) {
                    if (chosen && chosen !== active) {
                      guidance.suggestedReminder = String(chosen).padStart(2, "0") + ":00";
                      liveModels.m3bTracker.recordApplied(elapsed);
                    } else {
                      liveModels.m3bTracker.recordFallback("KEEP_CURRENT_REMINDER", elapsed);
                    }
                  } else {
                    liveModels.m3bTracker.recordShadow(elapsed, chosen !== undefined && chosen !== active);
                  }
                } else {
                  liveModels.m3bTracker.recordFallback("M3B_TIMEOUT", elapsed);
                }
              }
            }
          }
        } catch {
          liveModels.m3bTracker.recordError("M3B_INFERENCE_EXCEPTION", performance.now() - start);
        }
      }
    };
    const trackers = [liveModels.m2Tracker, liveModels.m3aTracker, liveModels.m3bTracker];
    if (trackers.some(t => t.canRunLive())) await evaluate();
    else if (trackers.some(t => t.canEvaluate())) {
      setImmediate(() => { void evaluate().catch(() => {
        for (const t of trackers) if (t.canEvaluate()) t.recordError("SHADOW_EXCEPTION");
      }); });
    }
    return guidance;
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
