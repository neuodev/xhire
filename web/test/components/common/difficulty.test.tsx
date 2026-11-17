import { renderInEnglish } from "@test/intl";
import { describe, expect, it } from "vitest";

import { DifficultyBars } from "@/components/common/difficulty";

/** Where the bars' files are, as the tests' image imports name them (vitest.config.ts). */
const BARS = "/src/components/common/bars";

/** The faint track under the bars: all three, from hard.svg. */
const TRACK = `text-faint opacity-35" style="mask:url(${BARS}/hard.svg)`;

/**
 * The bars a difficulty fills, in the body's colour, from its own file:
 *   "medium" → `text-body" style="mask:url(/src/components/common/bars/medium.svg)`
 */
function filledBars(file: string): string {
	return `text-body" style="mask:url(${BARS}/${file}.svg)`;
}

describe("DifficultyBars", () => {
	it("fills each difficulty's own bars over the faint track of all three", () => {
		const easy = renderInEnglish(<DifficultyBars difficulty="easy" label="Easy" />);
		const medium = renderInEnglish(<DifficultyBars difficulty="medium" label="Medium" />);
		const hard = renderInEnglish(<DifficultyBars difficulty="hard" label="Hard" />);

		expect(easy).toContain(TRACK);
		expect(easy).toContain(filledBars("easy"));
		expect(medium).toContain(filledBars("medium"));
		expect(hard).toContain(filledBars("hard"));
	});

	it("fills none while unset, still drawing the track", () => {
		const html = renderInEnglish(<DifficultyBars difficulty={null} label="Unset" />);

		expect(html).toContain(TRACK);
		expect(html).not.toContain("text-body");
	});

	it("names the difficulty to screen readers, the bars hidden from them", () => {
		const html = renderInEnglish(<DifficultyBars difficulty="hard" label="Senior" />);

		expect(html).toContain('role="img" aria-label="Senior"');
		expect(html).toContain('aria-hidden="true"');
		expect(html).not.toContain(">Senior<");
	});
});
