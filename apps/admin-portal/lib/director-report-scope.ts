// A report is bound to one authenticated actor and current branch scope.
// The API remains authoritative; this key only invalidates mounted UI state.
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

export function directorReportScopeKey(user: unknown): string | null {
  if (!user || typeof user !== "object" || Array.isArray(user)) return null;
  const { id, role, branchIds, active } = user as Record<string, unknown>;
  if (active !== true || typeof id !== "string" || !uuid.test(id) ||
      (role !== "center_director" && role !== "branch_director") || !Array.isArray(branchIds) ||
      !branchIds.every((v: unknown) => typeof v === "string" && uuid.test(v))) return null;
  const branches = [...new Set((branchIds as string[]).map(v => v.toLowerCase()))].sort();
  if (role === "branch_director" && !branches.length) return null;
  return JSON.stringify([id.toLowerCase(), role, branches]);
}
