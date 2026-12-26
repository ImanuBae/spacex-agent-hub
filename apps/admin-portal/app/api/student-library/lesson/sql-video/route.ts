import { connection } from "next/server";
import { sqlVideoRequest } from "../../../../../lib/lesson-sql-video.server";

// Always evaluate the runtime flags and owner proof for each request.
async function handle(request: Request) {
  await connection();
  return sqlVideoRequest(request);
}

export const GET = handle;
export const HEAD = handle;
