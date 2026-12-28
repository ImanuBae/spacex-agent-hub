import { readStudentLesson } from "../../../../lib/lesson-learner-authority.server";

export async function POST(request: Request) {
  return readStudentLesson(request);
}
