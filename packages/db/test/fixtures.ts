import { newAssessmentId } from "@xhire/common";

import type { NewCuratedAssessment } from "@/schemas/assessments";
import type { NewQuestion } from "@/schemas/questions";

/** A SHA-256 in hex, as an uploaded file's: a different file every call. */
export function newSha256(): string {
	const bytes = crypto.getRandomValues(new Uint8Array(32));
	return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** A word no other test uses, so a search for it finds only the calling test's rows. */
export function newWord(): string {
	return `zq${crypto.randomUUID().slice(0, 8)}`;
}

/** Two Sum with its solution, to index under a source id no other test uses, with `changes`. */
export function newQuestion(changes: Partial<NewQuestion> = {}): NewQuestion {
	return {
		source: "leetcode",
		sourceId: crypto.randomUUID(),
		number: "1",
		title: "Two Sum",
		difficulty: "easy",
		tags: ["Array", "Hash Table"],
		statement: "Given an array of integers `nums`",
		solution: "## Approach 1: Brute force",
		templates: { python: "class Solution:\n    def twoSum(self, nums, target):\n        " },
		...changes,
	};
}

/** A curated assessment to index, with a fresh id and folder. */
export function newCuratedAssessment(): NewCuratedAssessment {
	const id = newAssessmentId();
	return {
		id,
		slug: `prepaid-wallet-metering-api-${id}`,
		title: "Prepaid wallet metering API",
		focus: "Wallet API under concurrent calls",
		instructions: "## Context\n\nA metering service.",
		durationMinutes: 360,
		category: "backend",
		difficulty: "hard",
		tags: ["rest-api", "concurrency"],
		levels: ["senior"],
		rubric: ["Creating an account yields a balance of 0."],
		quality: 4,
		url: "https://github.com/acme/wallet-take-home",
	};
}
