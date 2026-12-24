import { expect, it } from "vitest";
import { conflictingClasses, OnlineCheckoutLimit } from "./self-registration.js";
const session = (start: string, end: string) => ({ startsAt: `2026-12-25T${start}:00Z`, endsAt: `2026-12-25T${end}:00Z` });
it("keeps the 20-course checkout bound and rejects overlapping scheduled classes", () => {
  expect(OnlineCheckoutLimit).toBe(20);
  const a = { id: "a", sessions: [session("09:00", "10:00")] };
  const b = { id: "b", sessions: [session("09:30", "11:00")] };
  expect(conflictingClasses([b, a])?.map(value => value.cls.id)).toEqual(["a", "b"]);
});
it("accepts adjacent sessions and self-paced classes without timetable conflict", () => {
  const a = { id: "a", sessions: [session("09:00", "10:00")] };
  const b = { id: "b", sessions: [session("10:00", "11:00")] };
  const c = { id: "c", selfPaced: true, sessions: [session("09:30", "10:30")] };
  expect(conflictingClasses([a, b, c])).toBeUndefined();
});
