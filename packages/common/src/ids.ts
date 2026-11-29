import { z } from "zod";

/**
 * Web Crypto, the one global this file needs. Node and Workers both have it, and this package assumes
 * no runtime's globals (tsconfig.json), so it says just this much of it.
 */
declare const crypto: { randomUUID(): string };

/**
 * Everything lives in D1, each under a UUID. Branded, so a JobId cannot be passed where an
 * ApplicationId is expected, and no plain string can be either.
 */
/** A company that hires (organizations), its recruiters' workspace. */
export const OrgIdSchema = z.uuid().brand("OrgId");
/** Anyone with an account (users): a candidate, a recruiter or one of our team. */
export const UserIdSchema = z.uuid().brand("UserId");
export const ApplicationIdSchema = z.uuid().brand("ApplicationId");
export const JobIdSchema = z.uuid().brand("JobId");
export const InterviewIdSchema = z.uuid().brand("InterviewId");
/** A section of an interview's plan. */
export const SectionIdSchema = z.uuid().brand("SectionId");
/** A question of an interview's plan, which is not a question of the library (QuestionId). */
export const InterviewQuestionIdSchema = z.uuid().brand("InterviewQuestionId");
/** A note the interviewer took. */
export const NoteIdSchema = z.uuid().brand("NoteId");
/** A row of the credit ledger; a charge's id is one. */
export const TransactionIdSchema = z.uuid().brand("TransactionId");
/** A conversation with the job-creation agent. */
export const SessionIdSchema = z.uuid().brand("SessionId");
/** One event of such a conversation. */
export const EventIdSchema = z.uuid().brand("EventId");
export const CvIdSchema = z.uuid().brand("CvId");
export const SkillIdSchema = z.uuid().brand("SkillId");
export const LocationIdSchema = z.uuid().brand("LocationId");
export const AssessmentIdSchema = z.uuid().brand("AssessmentId");
/** A question of the library, curated or a company's own. */
export const QuestionIdSchema = z.uuid().brand("QuestionId");
export const PostIdSchema = z.uuid().brand("PostId");
/** A saved revision of a post. */
export const RevisionIdSchema = z.uuid().brand("RevisionId");
/** A token other apps write the blog with. */
export const BlogTokenIdSchema = z.uuid().brand("BlogTokenId");
/** A secret in the vault. */
export const VaultEntryIdSchema = z.uuid().brand("VaultEntryId");
/** A token an app reads the vault with. */
export const VaultTokenIdSchema = z.uuid().brand("VaultTokenId");
/** One reading of the vault. */
export const VaultAccessIdSchema = z.uuid().brand("VaultAccessId");
/** One row of what a model used. */
export const UsageIdSchema = z.uuid().brand("UsageId");
/** A signed-in browser (sessions), not a conversation with the agent (SessionId). */
export const AuthSessionIdSchema = z.uuid().brand("AuthSessionId");
/** A one-time code we emailed (email_codes). */
export const EmailCodeIdSchema = z.uuid().brand("EmailCodeId");
/** An emailed invitation to join a company (invitations). */
export const InvitationIdSchema = z.uuid().brand("InvitationId");
/** An app a user let act as them through our MCP server, such as Claude (connections). */
export const ConnectionIdSchema = z.uuid().brand("ConnectionId");
/**
 * An app asking to act as a user through our MCP server, as OAuth names it: the https address of
 * its Client ID Metadata Document, which gives its name and where to send the user back.
 *   "https://chatgpt.com/oauth/client.json" → valid;  "http://chatgpt.com/oauth/client.json";
 *   "ChatGPT" → invalid
 */
export const OAuthClientIdSchema = z.url({ protocol: /^https$/ }).brand("OAuthClientId");
/**
 * A LiveKit room our agent is called into, named by the call it holds: an interview's id, the same
 * each time its candidate joins, or a playground call's (web/src/server/livekit.ts).
 */
export const LiveKitRoomIdSchema = z.uuid().brand("LiveKitRoomId");
/**
 * One test call of our voice agent, made from the admin's playground (/admin/playground/call) to
 * check the system works end to end: its container, the agent, Egress and the render.
 */
export const PlaygroundCallIdSchema = z.uuid().brand("PlaygroundCallId");

/**
 * A container of our LiveKit voice agent (agents/), as its pool names it
 * (containers/src/voice/pool.ts): voice-agent-0 to voice-agent-19. Not the job-creation agent,
 * which runs in the engine.
 *   "voice-agent-0" → valid;  "voice-agent-"; "agent-0"; "engine-v1" → invalid
 */
export const VoiceAgentContainerIdSchema = z
	.string()
	.regex(/^voice-agent-\d+$/u)
	.brand("VoiceAgentContainerId");

/**
 * A Message Batch of Claude's (engine/src/clients/anthropic.ts), as Anthropic names it: msgbatch_
 * and a base62 body, its length undocumented, so bounded rather than pinned.
 *   "msgbatch_01Ds2e2zj9ysUTzCNyvX3T8H" → valid;  "msgbatch_"; "batch_01Ds"; "01Ds" → invalid
 */
export const ClaudeBatchIdSchema = z
	.string()
	.regex(/^msgbatch_[0-9A-Za-z]{1,60}$/u)
	.brand("ClaudeBatchId");

/** A company's id (OrgIdSchema). */
export type OrgId = z.infer<typeof OrgIdSchema>;
/** A user's id (UserIdSchema). */
export type UserId = z.infer<typeof UserIdSchema>;
export type ApplicationId = z.infer<typeof ApplicationIdSchema>;
export type JobId = z.infer<typeof JobIdSchema>;
export type InterviewId = z.infer<typeof InterviewIdSchema>;
export type SectionId = z.infer<typeof SectionIdSchema>;
export type InterviewQuestionId = z.infer<typeof InterviewQuestionIdSchema>;
export type NoteId = z.infer<typeof NoteIdSchema>;
export type TransactionId = z.infer<typeof TransactionIdSchema>;
export type SessionId = z.infer<typeof SessionIdSchema>;
export type EventId = z.infer<typeof EventIdSchema>;
export type CvId = z.infer<typeof CvIdSchema>;
export type SkillId = z.infer<typeof SkillIdSchema>;
export type LocationId = z.infer<typeof LocationIdSchema>;
export type AssessmentId = z.infer<typeof AssessmentIdSchema>;
export type QuestionId = z.infer<typeof QuestionIdSchema>;
export type PostId = z.infer<typeof PostIdSchema>;
export type RevisionId = z.infer<typeof RevisionIdSchema>;
export type BlogTokenId = z.infer<typeof BlogTokenIdSchema>;
export type VaultEntryId = z.infer<typeof VaultEntryIdSchema>;
export type VaultTokenId = z.infer<typeof VaultTokenIdSchema>;
export type VaultAccessId = z.infer<typeof VaultAccessIdSchema>;
export type UsageId = z.infer<typeof UsageIdSchema>;
/** A signed-in browser's id (AuthSessionIdSchema). */
export type AuthSessionId = z.infer<typeof AuthSessionIdSchema>;
/** An emailed code's id (EmailCodeIdSchema). */
export type EmailCodeId = z.infer<typeof EmailCodeIdSchema>;
/** An invitation's id (InvitationIdSchema). */
export type InvitationId = z.infer<typeof InvitationIdSchema>;
export type ConnectionId = z.infer<typeof ConnectionIdSchema>;
export type OAuthClientId = z.infer<typeof OAuthClientIdSchema>;
export type LiveKitRoomId = z.infer<typeof LiveKitRoomIdSchema>;
export type PlaygroundCallId = z.infer<typeof PlaygroundCallIdSchema>;
export type VoiceAgentContainerId = z.infer<typeof VoiceAgentContainerIdSchema>;
export type ClaudeBatchId = z.infer<typeof ClaudeBatchIdSchema>;

/**
 * New ids, each random, for anything but a Temporal workflow, which must replay the same and has its
 * own (engine/src/workflows/ids.ts):
 *   newOrgId() → "7c1d2e3f-4a5b-4c6d-8e9f-0a1b2c3d4e5f"
 */
export function newOrgId(): OrgId {
	return asOrgId(crypto.randomUUID());
}

/** A new user's id, as sign-up gives one (models/users.ts). */
export function newUserId(): UserId {
	return asUserId(crypto.randomUUID());
}

/** A new signed-in browser's id, as a sign-in starts one (models/sessions.ts). */
export function newAuthSessionId(): AuthSessionId {
	return AuthSessionIdSchema.parse(crypto.randomUUID());
}

/** A new emailed code's id, as sending one gives it (models/codes.ts). */
export function newEmailCodeId(): EmailCodeId {
	return EmailCodeIdSchema.parse(crypto.randomUUID());
}

/** A new invitation's id, as inviting an email gives it (models/invitations.ts). */
export function newInvitationId(): InvitationId {
	return InvitationIdSchema.parse(crypto.randomUUID());
}

/** A new connection's id, made as the app's code is exchanged (db's models/connections.ts). */
export function newConnectionId(): ConnectionId {
	return ConnectionIdSchema.parse(crypto.randomUUID());
}

export function newApplicationId(): ApplicationId {
	return asApplicationId(crypto.randomUUID());
}

export function newJobId(): JobId {
	return asJobId(crypto.randomUUID());
}

export function newInterviewId(): InterviewId {
	return asInterviewId(crypto.randomUUID());
}

export function newSectionId(): SectionId {
	return asSectionId(crypto.randomUUID());
}

export function newInterviewQuestionId(): InterviewQuestionId {
	return asInterviewQuestionId(crypto.randomUUID());
}

export function newNoteId(): NoteId {
	return asNoteId(crypto.randomUUID());
}

export function newUsageId(): UsageId {
	return asUsageId(crypto.randomUUID());
}

export function newAssessmentId(): AssessmentId {
	return asAssessmentId(crypto.randomUUID());
}

export function newQuestionId(): QuestionId {
	return asQuestionId(crypto.randomUUID());
}

export function newPostId(): PostId {
	return asPostId(crypto.randomUUID());
}

export function newVaultEntryId(): VaultEntryId {
	return asVaultEntryId(crypto.randomUUID());
}

export function newVaultTokenId(): VaultTokenId {
	return asVaultTokenId(crypto.randomUUID());
}

export function newVaultAccessId(): VaultAccessId {
	return asVaultAccessId(crypto.randomUUID());
}

export function newCvId(): CvId {
	return asCvId(crypto.randomUUID());
}

export function newSessionId(): SessionId {
	return asSessionId(crypto.randomUUID());
}

export function newEventId(): EventId {
	return asEventId(crypto.randomUUID());
}

export function newTransactionId(): TransactionId {
	return asTransactionId(crypto.randomUUID());
}

export function newLocationId(): LocationId {
	return asLocationId(crypto.randomUUID());
}

export function newSkillId(): SkillId {
	return asSkillId(crypto.randomUUID());
}

export function newRevisionId(): RevisionId {
	return asRevisionId(crypto.randomUUID());
}

export function newBlogTokenId(): BlogTokenId {
	return asBlogTokenId(crypto.randomUUID());
}

/**
 * Each id from a plain string, which throws when it is not one, and whether a string is one, for a
 * caller to whom that is an answer rather than a failure:
 *   asJobId("0b6f2c9e-…")  → the JobId
 *   asJobId("nope")        → throws
 *   isJobId("nope")        → false
 */
export function asOrgId(value: string): OrgId {
	return OrgIdSchema.parse(value);
}

export function isOrgId(value: string): value is OrgId {
	return OrgIdSchema.safeParse(value).success;
}

export function asUserId(value: string): UserId {
	return UserIdSchema.parse(value);
}

export function isUserId(value: string): value is UserId {
	return UserIdSchema.safeParse(value).success;
}

export function asApplicationId(value: string): ApplicationId {
	return ApplicationIdSchema.parse(value);
}

export function isApplicationId(value: string): value is ApplicationId {
	return ApplicationIdSchema.safeParse(value).success;
}

export function asJobId(value: string): JobId {
	return JobIdSchema.parse(value);
}

export function isJobId(value: string): value is JobId {
	return JobIdSchema.safeParse(value).success;
}

export function asInterviewId(value: string): InterviewId {
	return InterviewIdSchema.parse(value);
}

export function isInterviewId(value: string): value is InterviewId {
	return InterviewIdSchema.safeParse(value).success;
}

export function asSectionId(value: string): SectionId {
	return SectionIdSchema.parse(value);
}

export function isSectionId(value: string): value is SectionId {
	return SectionIdSchema.safeParse(value).success;
}

export function asInterviewQuestionId(value: string): InterviewQuestionId {
	return InterviewQuestionIdSchema.parse(value);
}

export function isInterviewQuestionId(value: string): value is InterviewQuestionId {
	return InterviewQuestionIdSchema.safeParse(value).success;
}

export function asNoteId(value: string): NoteId {
	return NoteIdSchema.parse(value);
}

export function isNoteId(value: string): value is NoteId {
	return NoteIdSchema.safeParse(value).success;
}

export function asTransactionId(value: string): TransactionId {
	return TransactionIdSchema.parse(value);
}

export function isTransactionId(value: string): value is TransactionId {
	return TransactionIdSchema.safeParse(value).success;
}

export function asSessionId(value: string): SessionId {
	return SessionIdSchema.parse(value);
}

export function isSessionId(value: string): value is SessionId {
	return SessionIdSchema.safeParse(value).success;
}

export function asEventId(value: string): EventId {
	return EventIdSchema.parse(value);
}

export function isEventId(value: string): value is EventId {
	return EventIdSchema.safeParse(value).success;
}

export function asCvId(value: string): CvId {
	return CvIdSchema.parse(value);
}

export function isCvId(value: string): value is CvId {
	return CvIdSchema.safeParse(value).success;
}

export function asSkillId(value: string): SkillId {
	return SkillIdSchema.parse(value);
}

export function isSkillId(value: string): value is SkillId {
	return SkillIdSchema.safeParse(value).success;
}

export function asLocationId(value: string): LocationId {
	return LocationIdSchema.parse(value);
}

export function isLocationId(value: string): value is LocationId {
	return LocationIdSchema.safeParse(value).success;
}

export function asAssessmentId(value: string): AssessmentId {
	return AssessmentIdSchema.parse(value);
}

export function isAssessmentId(value: string): value is AssessmentId {
	return AssessmentIdSchema.safeParse(value).success;
}

export function asQuestionId(value: string): QuestionId {
	return QuestionIdSchema.parse(value);
}

export function isQuestionId(value: string): value is QuestionId {
	return QuestionIdSchema.safeParse(value).success;
}

export function asPostId(value: string): PostId {
	return PostIdSchema.parse(value);
}

export function isPostId(value: string): value is PostId {
	return PostIdSchema.safeParse(value).success;
}

export function asRevisionId(value: string): RevisionId {
	return RevisionIdSchema.parse(value);
}

export function isRevisionId(value: string): value is RevisionId {
	return RevisionIdSchema.safeParse(value).success;
}

export function asBlogTokenId(value: string): BlogTokenId {
	return BlogTokenIdSchema.parse(value);
}

export function isBlogTokenId(value: string): value is BlogTokenId {
	return BlogTokenIdSchema.safeParse(value).success;
}

export function asVaultEntryId(value: string): VaultEntryId {
	return VaultEntryIdSchema.parse(value);
}

export function isVaultEntryId(value: string): value is VaultEntryId {
	return VaultEntryIdSchema.safeParse(value).success;
}

export function asVaultTokenId(value: string): VaultTokenId {
	return VaultTokenIdSchema.parse(value);
}

export function isVaultTokenId(value: string): value is VaultTokenId {
	return VaultTokenIdSchema.safeParse(value).success;
}

export function asVaultAccessId(value: string): VaultAccessId {
	return VaultAccessIdSchema.parse(value);
}

export function isVaultAccessId(value: string): value is VaultAccessId {
	return VaultAccessIdSchema.safeParse(value).success;
}

export function asUsageId(value: string): UsageId {
	return UsageIdSchema.parse(value);
}

export function isUsageId(value: string): value is UsageId {
	return UsageIdSchema.safeParse(value).success;
}
