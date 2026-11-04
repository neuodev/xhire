import { uuid4 } from "@temporalio/workflow";
import {
	type EventId,
	EventIdSchema,
	type InterviewId,
	InterviewIdSchema,
	type InterviewQuestionId,
	InterviewQuestionIdSchema,
	type SectionId,
	SectionIdSchema,
	type TransactionId,
	TransactionIdSchema,
	type UsageId,
	UsageIdSchema,
} from "@xhire/common";

import type { CallIds } from "@/interview/shared";

/**
 * New ids for a workflow to make, from its own uuid4, which replays the same, so a retried activity
 * finds what the first attempt wrote. Workflow code uses these, never the `new…Id` of @xhire/common,
 * whose random ids would differ on replay.
 */

/** A new row of the credit ledger: a charge's id. */
export function newTxId(): TransactionId {
	return TransactionIdSchema.parse(uuid4());
}

/** A new interview. */
export function newInterviewId(): InterviewId {
	return InterviewIdSchema.parse(uuid4());
}

/** A new section of an interview's plan. */
export function newSectionId(): SectionId {
	return SectionIdSchema.parse(uuid4());
}

/** A new question of an interview's plan. */
export function newInterviewQuestionId(): InterviewQuestionId {
	return InterviewQuestionIdSchema.parse(uuid4());
}

/** What names a call's sections and questions, for a retried write to write the same rows. */
export const CALL_IDS: CallIds = { section: newSectionId, question: newInterviewQuestionId };

/** A new event of an agent's conversation. */
export function newEventId(): EventId {
	return EventIdSchema.parse(uuid4());
}

/** A new row of what a model used. */
export function newUsageId(): UsageId {
	return UsageIdSchema.parse(uuid4());
}
