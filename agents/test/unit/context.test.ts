import { expect, it } from "vitest";

import { CONTEXT_TAG, contextNote } from "@/context";

it("wraps our words in the context tag", () => {
	expect(contextNote("Clock: 6 of 15 minutes used, 9 left.")).toBe(
		"<xhire-context>Clock: 6 of 15 minutes used, 9 left.</xhire-context>",
	);
});

it("names the tag the tasks' instructions tell the model about", () => {
	expect(CONTEXT_TAG).toBe("xhire-context");
});
