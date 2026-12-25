import { expect, it } from "vitest";
import { interestTrack } from "./career-guides.js";

it.each([
  "toi khong thich bao cao",
  "toi khong\tthich bao cao",
  "toi khong\nthich bao cao",
  "toi khong-thich bao cao",
  "toi khong: thich bao cao",
  "toi thich bao cao, du doan",
  "toi thich bao cao va du doan",
  "toi co le thich bao cao",
  "neu toi thich bao cao",
  ...[0, 1, 0xd800, 0xe000, 0xfdd0].map(n => `toi khong${String.fromCharCode(n)}thich bao cao`),
])("does not infer a career from negative, ambiguous or malformed input: %j", text => {
  expect(interestTrack(text)).toBeUndefined();
});

it.each(["toi thich bao cao", "Tôi thích báo cáo!", "xem so lieu va lam bao cao"])(
  "retains a clear positive interest: %s", text => {
    expect(interestTrack(text)).toBe("Data Analyst");
  },
);
