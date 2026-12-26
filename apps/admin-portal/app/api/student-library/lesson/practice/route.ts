import { readPracticeConfig } from "../../../../../lib/lesson-learner-authority.server";

export async function POST(request: Request) { return readPracticeConfig(request); }
