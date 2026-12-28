import {adminLessonRequest} from "../../../lib/lesson-edition-admin.server";
export async function POST(request:Request){return adminLessonRequest(request);}
