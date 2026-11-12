import { describe, expect, it } from "vitest";

import { PlaygroundState } from "@/workflows/playground/state";

describe("PlaygroundState", () => {
	it("waits for the call to end, before anything else", () => {
		const state = new PlaygroundState();

		expect(state.phase).toBe("waiting");
		expect(state.ended).toBe(false);
	});

	it("takes the call's end once, a second changing nothing", () => {
		const state = new PlaygroundState();

		expect(state.receive()).toBe(true);
		expect(state.receive()).toBe(false);
		expect(state.phase).toBe("recording");
		expect(state.ended).toBe(true);
	});

	it("moves on through rendering to built, a later end changing nothing", () => {
		const state = new PlaygroundState();
		state.receive();

		state.recorded();
		expect(state.phase).toBe("rendering");

		state.built();
		expect(state.receive()).toBe(false);
		expect(state.phase).toBe("built");
	});

	it("fails from whichever step it is at", () => {
		const state = new PlaygroundState();
		state.receive();

		state.failed();

		expect(state.phase).toBe("failed");
		expect(state.ended).toBe(true);
	});
});
