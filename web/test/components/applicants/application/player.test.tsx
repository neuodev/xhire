// @vitest-environment jsdom
import { Activity, act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Player } from "@/components/applicants/application/player";

let root: Root;

/** The player in its tab, shown or hidden. */
async function draw(mode: "visible" | "hidden") {
	await act(async () =>
		root.render(
			<Activity mode={mode}>
				<Player src="/video" />
			</Activity>,
		),
	);
}

beforeEach(() => {
	vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
	root = createRoot(document.createElement("div"));
});

afterEach(async () => {
	await act(async () => root.unmount());
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe("Player", () => {
	it("leaves the video alone while its tab shows, and pauses it as the tab hides", async () => {
		const pause = vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
		await draw("visible");
		expect(pause).not.toHaveBeenCalled();
		await draw("hidden");
		expect(pause).toHaveBeenCalledOnce();
	});
});
