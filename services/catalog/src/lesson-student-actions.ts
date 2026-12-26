import { lessonGradeResultSchema, lessonPracticeConfigSchema, type AuthorLessonViewV1,
  type LessonGradeRequest, type LessonPracticeRequest } from "@spacex/contracts";
import { HttpError } from "@spacex/http";

export const lessonChanged = () => new HttpError(409, "LESSON_CHANGED", "Lesson changed");
const invalid = () => new HttpError(400, "INVALID_INPUT", "Invalid lesson request");

function matches(author: AuthorLessonViewV1, request: LessonGradeRequest | LessonPracticeRequest) {
  return author.courseCode === request.courseCode && author.lessonId === request.lessonId &&
    author.releaseId === request.releaseId && author.revision === request.revision;
}

// Pure adaptation of the reviewed stateless grader. Caller has already reverified owner,
// freshly resolved the exact release and locked its authoritative author view. No ledger:
// same request/attempt is deterministic; client freezes retry input, no persistence claim.
export function gradeLesson(author: AuthorLessonViewV1, request: LessonGradeRequest, attemptId: string) {
  if (!matches(author, request)) throw lessonChanged();
  const block = author.blocks.find(b => b.kind === "questions");
  if (!block || block.kind !== "questions" || !block.published || block.quizId.toLowerCase() !== request.quizId)
    throw lessonChanged();
  const answers = new Map(request.answers.map(a => [a.questionId, a.choiceId]));
  if (answers.size !== block.questions.length || request.answers.length !== answers.size ||
      new Set(block.questions.map(question => question.id.toLowerCase())).size !== block.questions.length ||
      block.questions.some(q => !q.choices.some(c => c.id.toLowerCase() === answers.get(q.id.toLowerCase()))))
    throw invalid();
  const feedback = block.questions.map(q => ({
    questionId: q.id, correct: answers.get(q.id.toLowerCase()) === q.correctChoiceId.toLowerCase(),
    ...(q.explanation !== undefined ? { explanation: q.explanation } : {}),
  }));
  return lessonGradeResultSchema.parse({
    scope: { courseCode: request.courseCode, lessonId: request.lessonId, releaseId: request.releaseId,
      revision: request.revision, quizId: request.quizId }, attemptId,
    score: feedback.filter(item => item.correct).length, total: feedback.length, feedback,
  });
}

// Manual config delivery only. No execution, evaluator, hidden checks, or stored student input.
export function practiceConfig(author: AuthorLessonViewV1, request: LessonPracticeRequest, until: number) {
  if (!matches(author, request)) throw lessonChanged();
  const block = author.blocks.find(b => b.kind === "practice");
  if (!block || block.kind !== "practice" || !block.published || block.id.toLowerCase() !== request.blockId)
    throw lessonChanged();
  const parsed = lessonPracticeConfigSchema.safeParse({
    ...request, schemaVersion: 1, engine: block.engine, engineVersion: block.engineVersion,
    starter: block.starter, ...(block.datasetId === undefined ? {} : { datasetId: block.datasetId }),
    publicChecks: block.publicChecks, validUntil: new Date(until).toISOString(),
  });
  if (!parsed.success) throw lessonChanged();
  return parsed.data;
}
