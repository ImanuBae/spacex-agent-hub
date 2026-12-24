import { z } from "zod";

export const ChatMessageInput = z.object({ clientMessageId: z.uuid(), text: z.string().trim().min(1).max(2000) }).strict();
export const ConversationModeInput = z.object({ expectedVersion: z.number().int().positive(), mode: z.enum(["AI", "HUMAN"]) }).strict();
export const ConversationProof = z.object({ jobId: z.uuid(), leaseToken: z.uuid(), attempt: z.number().int().positive() }).strict();
export const ChatSources = z.array(z.object({
  api: z.enum(["catalog.courses", "catalog.packages", "classes.list"]), readAt: z.iso.datetime(),
  offers: z.array(z.object({ packageId: z.uuid(), name: z.string().trim().min(1).max(200),
    code: z.string().max(50).optional(), title: z.string().max(200).optional(),
    price: z.int().nonnegative().optional(), level: z.string().max(40).optional(),
    meta: z.string().max(160).optional(), reason: z.string().max(180).optional(), step: z.int().positive().optional() }).strict()).max(3).optional(),
}).strict()).max(4);
export const ConversationDraft = ConversationProof.extend({ text: z.string().trim().min(1).max(4000), sources: ChatSources,
  model: z.string().min(1).max(150), errorCode: z.enum(["DATA_POLICY_BLOCKED", "MISSING_KEY", "QUOTA", "TIMEOUT", "TOOL_ERROR", "MODEL_ERROR", "DENIED", "HANDOFF"]).optional(),
}).strict();
