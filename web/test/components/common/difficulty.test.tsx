import { renderInEnglish } from "@test/intl";
import { describe, expect, it } from "vitest";

import { DifficultyBars } from "@/components/common/difficulty";

/** How many of the markup's bars are filled: its pieces around `data-filled="true"`, less one. */
function filled(html: string): number {
	return html.split('data-filled="true"').length - 1;
}

describe("DifficultyBars", () => {
	it("fills a bar per level, from the shortest", () => {
		expect(filled(renderInEnglish(<DifficultyBars difficulty="easy" label="Easy" />))).toBe(1);
		expect(filled(renderInEnglish(<DifficultyBars difficulty="medium" label="Medium" />))).toBe(2);
		expect(filled(renderInEnglish(<DifficultyBars difficulty="hard" label="Hard" />))).toBe(3);
	});

	it("fills none while unset, still drawing all three", () => {
		const html = renderInEnglish(<DifficultyBars difficulty={null} label="Unset" />);

		expect(filled(html)).toBe(0);
		expect(html.match(/<rect /g)).toHaveLength(3);
	});

	it("draws the bars rising by 3 from a common base, 5 apart", () => {
		const html = renderInEnglish(<DifficultyBars difficulty="hard" label="Hard" />);

		expect(html).toContain('viewBox="0 0 16 16"');
		expect(html).toContain('x="2" y="10" width="3" height="4" rx="1"');
		expect(html).toContain('x="7" y="7" width="3" height="7" rx="1"');
		expect(html).toContain('x="12" y="4" width="3" height="10" rx="1"');
	});

	it("names the difficulty to screen readers, the bars hidden from them", () => {
		const html = renderInEnglish(<DifficultyBars difficulty="hard" label="Senior" />);

		expect(html).toContain('role="img" aria-label="Senior"');
		expect(html).toContain('aria-hidden="true"');
		expect(html).not.toContain(">Senior<");
	});
});
