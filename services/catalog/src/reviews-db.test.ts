import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { registerCourseReviews } from "./reviews.js";

const database = process.env.CATALOG_TEST_DATABASE_URL ?? process.env.DATABASE_URL;

describe.skipIf(!database)("course reviews on PostgreSQL", () => {
  const pool = new pg.Pool({ connectionString: database });
  const courseId = randomUUID();
  const code = "REV-" + randomUUID().slice(0, 12);
  const secret = "test-reviews-secret-at-least-thirty-two-chars";
  const accountA = randomUUID();
  const accountB = randomUUID();
  let server: Server;
  let base: string;

  beforeAll(async () => {
    await pool.query(
      "INSERT INTO courses(id,code,name,goal,level,delivery_modes,price_vnd,status) VALUES($1,$2,'Review Test','Goal','beginner','{online}',1000,'active')",
      [courseId, code],
    );
    server = createApp("reviews-test", app => {
      registerCourseReviews(app, pool, secret);
    }).listen(0, "127.0.0.1");
    await new Promise<void>(resolve => server.once("listening", resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    server?.close();
    await pool.query("DELETE FROM course_reviews WHERE course_id=$1", [courseId]);
    await pool.query("DELETE FROM courses WHERE id=$1", [courseId]);
    await pool.end();
  });

  it("defaults to 5 stars with zero reviews, then updates average and breakdown on student reviews", async () => {
    const headers = { "content-type": "application/json", "x-catalog-learning-secret": secret };

    const initial = await fetch(`${base}/internal/reviews/${courseId}`, { headers });
    expect(initial.status).toBe(200);
    expect((await initial.json()).data).toMatchObject({
      ratingAverage: 5,
      ratingCount: 0,
      reviews: [],
      myReview: null,
    });

    const first = await fetch(`${base}/internal/reviews/${courseId}/${accountA}`, {
      method: "PUT",
      headers,
      body: JSON.stringify({ rating: 4, comment: "Dễ hiểu, nhiều ví dụ", reviewerName: "Lan" }),
    });
    expect(first.status).toBe(200);
    expect((await first.json()).data).toMatchObject({
      ratingAverage: 4,
      ratingCount: 1,
      ratingBreakdown: { "1": 0, "2": 0, "3": 0, "4": 1, "5": 0 },
    });

    const second = await fetch(`${base}/internal/reviews/${courseId}/${accountB}`, {
      method: "PUT",
      headers,
      body: JSON.stringify({ rating: 5, comment: "Rất thực tế", reviewerName: "Huy" }),
    });
    expect(second.status).toBe(200);
    expect((await second.json()).data).toMatchObject({
      ratingAverage: 4.5,
      ratingCount: 2,
      ratingBreakdown: { "1": 0, "2": 0, "3": 0, "4": 1, "5": 1 },
    });

    // Updating the same student's review overwrites instead of duplicating
    const updated = await fetch(`${base}/internal/reviews/${courseId}/${accountA}`, {
      method: "PUT",
      headers,
      body: JSON.stringify({ rating: 5, comment: "Học xong rất ổn", reviewerName: "Lan" }),
    });
    expect(updated.status).toBe(200);
    const body = (await updated.json()).data;
    expect(body).toMatchObject({
      ratingAverage: 5,
      ratingCount: 2,
      ratingBreakdown: { "1": 0, "2": 0, "3": 0, "4": 0, "5": 2 },
    });
    expect(body.reviews).toHaveLength(2);
  });
});
