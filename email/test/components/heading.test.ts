import { SAMPLES } from "@test/samples";
import { describe, expect, it } from "vitest";
import { renderEmail } from "@/render";

describe("Heading", () => {
	it("tracks English", async () => {
		const { html } = await renderEmail(SAMPLES["assessment-invitation"]);
		expect(html).toContain("letter-spacing:-0.4px");
	});

	it("leaves Arabic untracked", async () => {
		const { html } = await renderEmail({ ...SAMPLES["assessment-invitation"], locale: "ar" });
		expect(html).toContain("letter-spacing:0em");
	});
});
