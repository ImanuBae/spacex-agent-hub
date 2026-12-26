import { gradeStudentLesson } from "../../../../../lib/lesson-learner-authority.server";

export async function POST(request: Request) { return gradeStudentLesson(request); }
