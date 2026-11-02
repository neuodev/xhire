import { expect, it } from "vitest";

import { CONTEXT_TAG, wrapContextNote } from "@/context";

it("wraps our words in the context tag", () => {
	expect(wrapContextNote("Clock: 6 of 15 minutes used, 9 left.")).toBe(
		"<xhire-context>Clock: 6 of 15 minutes used, 9 left.</xhire-context>",
	);
});

it("names the tag the tasks' instructions tell the model about", () => {
	expect(CONTEXT_TAG).toBe("xhire-context");
});
