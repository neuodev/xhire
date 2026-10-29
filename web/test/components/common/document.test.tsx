import { renderInEnglish } from "@test/intl";
import { describe, expect, it } from "vitest";

import { Property, PropertyCard } from "@/components/common/document";

describe("PropertyCard", () => {
	it("heads its properties with its title, as Linear's Properties card", () => {
		const html = renderInEnglish(
			<PropertyCard title="Properties">
				<Property label="Seniority">Senior</Property>
			</PropertyCard>,
		);

		expect(html).toContain(">Properties</h2>");
		expect(html).toContain(">Seniority</span>");
		expect(html).toContain(">Senior</span>");
	});

	it("has no heading without a title", () => {
		const html = renderInEnglish(
			<PropertyCard>
				<Property label="Seniority">Senior</Property>
			</PropertyCard>,
		);

		expect(html).not.toContain("<h2");
	});

	it("renders empty, and so hides, when none of its properties has a value", () => {
		const html = renderInEnglish(
			<PropertyCard>
				<Property label="Used in">{null}</Property>
			</PropertyCard>,
		);

		expect(html).toMatch(/<section class="[^"]*empty:hidden[^"]*"><\/section>/);
	});
});
