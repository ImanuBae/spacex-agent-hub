import { describe, expect, it } from "vitest";
import { directorReportScopeKey } from "./director-report-scope";

const id = (n: number) => "cafe0000-0000-4000-8000-" + String(n).padStart(12, "0");
const actor = { id: id(1), role: "branch_director", branchIds: [id(2), id(3)], active: true };

describe("director report scope boundary", () => {
  it("changes the whole report subtree key on an actor or branch change, not branch ordering", () => {
    const a = directorReportScopeKey(actor);
    expect(a).not.toBeNull();
    expect(directorReportScopeKey({ ...actor, branchIds: [id(3), id(2), id(3)] })).toBe(a);
    expect(directorReportScopeKey({ ...actor, branchIds: [id(4)] })).not.toBe(a);
    expect(directorReportScopeKey({ ...actor, id: id(5) })).not.toBe(a);
    expect(directorReportScopeKey({ ...actor, role: "center_director" })).not.toBe(a);
  });
  it("fails closed for absent, inactive, unsupported or malformed actor scope", () => {
    for (const user of [null, [], {}, { ...actor, id: "forged" }, { ...actor, active: false },
      { ...actor, role: "teacher" }, { ...actor, branchIds: [] }, { ...actor, branchIds: ["invalid"] },
      { ...actor, branchIds: null }]) expect(directorReportScopeKey(user)).toBeNull();
    expect(directorReportScopeKey({ ...actor, role: "center_director", branchIds: [] })).not.toBeNull();
  });
});
