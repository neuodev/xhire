import { describe, expect, it } from "vitest";

import { revision } from "@/interview/shared";
import { buildConversation } from "@/shared/attempts";

/** The sources, as the first message always holds them. */
const SOURCES = {
	role: "user",
	content: [{ type: "text", text: "# Job", cache_control: { type: "ephemeral" } }],
};

describe("buildConversation", () => {
	it("holds only the sources the first time", () => {
		expect(buildConversation({ message: "# Job", feedback: null, revision })).toEqual([SOURCES]);
	});

	it("goes on from the last answer when asked again, with the rules it broke", () => {
		const failed = [{ key: "grounded", rationale: "The AI question is generic." }];

		const messages = buildConversation({
			message: "# Job",
			feedback: { answer: { question: "Why?" }, failed },
			revision,
		});

		expect(messages).toEqual([
			SOURCES,
			{ role: "assistant", content: '{"question":"Why?"}' },
			{ role: "user", content: revision.render({ failed }) },
		]);
	});
});
