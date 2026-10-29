import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { SkillIcon } from "@/components/common/skills";

describe("SkillIcon", () => {
	it("holds the logo's place with a skeleton while it loads, the logo hidden under it", () => {
		const html = renderToStaticMarkup(<SkillIcon url="https://cdn.example.com/react.svg" />);

		expect(html).toContain('<span aria-hidden="true" class="animate-pulse');
		expect(html).toContain('src="https://cdn.example.com/react.svg"');
		expect(html).toContain('data-loaded="false"');
	});

	it("draws the generic icon, with no skeleton, for a skill with no logo", () => {
		const html = renderToStaticMarkup(<SkillIcon url={null} />);

		expect(html).toContain("lucide-puzzle");
		expect(html).not.toContain("animate-pulse");
	});
});
