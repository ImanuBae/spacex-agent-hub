import { ApiError, request } from "../request";

type ConversationAudit = {
  id: string;
  conversationId: string;
  actorId: string;
  action: "mode.HUMAN" | "mode.AI";
  createdAt: string;
};
type AccountName = { id: string; name: string };
export type AuditLog = ConversationAudit & { performedBy?: string };

export async function getAuditLogs(signal: AbortSignal): Promise<AuditLog[]> {
  const events = await request<ConversationAudit[]>("/api/v1/conversations/audit", { signal });
  if (!events.length) return [];
  const accounts = await request<AccountName[]>("/api/v1/accounts", { signal });
  const names = new Map(accounts.map(account => [account.id, account.name]));
  const missing = new Set(events.map(event => event.actorId).filter(id => !names.has(id)));
  await Promise.all([...missing].map(async id => {
    try {
      const account = await request<AccountName>(`/api/v1/accounts/${encodeURIComponent(id)}`, { signal });
      names.set(account.id, account.name);
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 404) throw error;
    }
  }));
  return events.map(event => ({ ...event, performedBy: names.get(event.actorId) }));
}
