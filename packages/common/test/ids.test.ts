import { describe, expect, it } from "vitest";

import * as ids from "@/ids";

const ORG = "org_2Z8sQ8gGNEc4UvQ0Lq7c1sOBbXa";
const USER = "user_2Z8sQ8gGNEc4UvQ0Lq7c1sOBbXa";
const UUID = "0b6f2c9e-4d1a-4c3b-9a7e-2f5d8c1b6a90";

describe("an organization's id", () => {
	it("takes a Clerk organization id", () => {
		expect(ids.asOrgId(ORG)).toBe(ORG);
		expect(ids.isOrgId(ORG)).toBe(true);
	});

	it.each([USER, "org_", "org_with-dash"])("refuses %s", (value) => {
		expect(() => ids.asOrgId(value)).toThrow();
		expect(ids.isOrgId(value)).toBe(false);
	});
});

describe("a LiveKit room's id", () => {
	it("takes a UUID, as an interview's id names its room", () => {
		expect(ids.LiveKitRoomIdSchema.parse(UUID)).toBe(UUID);
	});

	it.each(["", "room-1"])("refuses %s", (value) => {
		expect(ids.LiveKitRoomIdSchema.safeParse(value).success).toBe(false);
	});
});

describe("a voice agent container's id", () => {
	it("takes voice-agent-<n>", () => {
		expect(ids.VoiceAgentContainerIdSchema.parse("voice-agent-0")).toBe("voice-agent-0");
		expect(ids.VoiceAgentContainerIdSchema.parse("voice-agent-19")).toBe("voice-agent-19");
	});

	it.each(["voice-agent-", "agent-0", "engine-v1", "voice-agent-x"])("refuses %s", (value) => {
		expect(ids.VoiceAgentContainerIdSchema.safeParse(value).success).toBe(false);
	});
});

describe("a Claude batch's id", () => {
	it("takes msgbatch_ and its base62 body", () => {
		const id = "msgbatch_01Ds2e2zj9ysUTzCNyvX3T8H";
		expect(ids.ClaudeBatchIdSchema.parse(id)).toBe(id);
	});

	it.each(["msgbatch_", "batch_01Ds", "01Ds", "msgbatch_01-Ds"])("refuses %s", (value) => {
		expect(ids.ClaudeBatchIdSchema.safeParse(value).success).toBe(false);
	});
});

describe("a user's id", () => {
	it("takes a Clerk user id", () => {
		expect(ids.asUserId(USER)).toBe(USER);
		expect(ids.isUserId(USER)).toBe(true);
	});

	it.each([ORG, "user_"])("refuses %s", (value) => {
		expect(() => ids.asUserId(value)).toThrow();
		expect(ids.isUserId(value)).toBe(false);
	});
});

describe.each([
	["application", ids.asApplicationId, ids.isApplicationId],
	["job", ids.asJobId, ids.isJobId],
	["interview", ids.asInterviewId, ids.isInterviewId],
	["section", ids.asSectionId, ids.isSectionId],
	["interview question", ids.asInterviewQuestionId, ids.isInterviewQuestionId],
	["note", ids.asNoteId, ids.isNoteId],
	["transaction", ids.asTransactionId, ids.isTransactionId],
	["session", ids.asSessionId, ids.isSessionId],
	["event", ids.asEventId, ids.isEventId],
	["CV", ids.asCvId, ids.isCvId],
	["skill", ids.asSkillId, ids.isSkillId],
	["location", ids.asLocationId, ids.isLocationId],
	["assessment", ids.asAssessmentId, ids.isAssessmentId],
	["question", ids.asQuestionId, ids.isQuestionId],
	["post", ids.asPostId, ids.isPostId],
	["revision", ids.asRevisionId, ids.isRevisionId],
	["blog token", ids.asBlogTokenId, ids.isBlogTokenId],
	["vault entry", ids.asVaultEntryId, ids.isVaultEntryId],
	["vault token", ids.asVaultTokenId, ids.isVaultTokenId],
	["vault access", ids.asVaultAccessId, ids.isVaultAccessId],
	["usage", ids.asUsageId, ids.isUsageId],
])("a %s's id", (_, as, is) => {
	it("takes a UUID", () => {
		expect(as(UUID)).toBe(UUID);
		expect(is(UUID)).toBe(true);
	});

	it.each(["anything", "", ORG])("refuses %j", (value) => {
		expect(() => as(value)).toThrow();
		expect(is(value)).toBe(false);
	});
});

describe.each([
	["application", ids.newApplicationId, ids.isApplicationId],
	["job", ids.newJobId, ids.isJobId],
	["interview", ids.newInterviewId, ids.isInterviewId],
	["section", ids.newSectionId, ids.isSectionId],
	["interview question", ids.newInterviewQuestionId, ids.isInterviewQuestionId],
	["note", ids.newNoteId, ids.isNoteId],
	["usage", ids.newUsageId, ids.isUsageId],
	["assessment", ids.newAssessmentId, ids.isAssessmentId],
	["question", ids.newQuestionId, ids.isQuestionId],
	["post", ids.newPostId, ids.isPostId],
	["vault entry", ids.newVaultEntryId, ids.isVaultEntryId],
	["vault token", ids.newVaultTokenId, ids.isVaultTokenId],
	["vault access", ids.newVaultAccessId, ids.isVaultAccessId],
	["CV", ids.newCvId, ids.isCvId],
	["session", ids.newSessionId, ids.isSessionId],
	["event", ids.newEventId, ids.isEventId],
	["transaction", ids.newTransactionId, ids.isTransactionId],
	["location", ids.newLocationId, ids.isLocationId],
	["skill", ids.newSkillId, ids.isSkillId],
	["revision", ids.newRevisionId, ids.isRevisionId],
	["blog token", ids.newBlogTokenId, ids.isBlogTokenId],
])("a new %s id", (_, make, is) => {
	it("is a valid id, different each time", () => {
		expect(is(make())).toBe(true);
		expect(make()).not.toBe(make());
	});
});
