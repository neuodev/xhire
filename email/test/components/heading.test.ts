import { SAMPLES } from "@test/samples";
import { describe, expect, it } from "vitest";
import { renderEmail } from "@/render";

describe("Heading", () => {
	it("tracks English", async () => {
		const { html } = await renderEmail(SAMPLES.hello);
		expect(html).toContain("letter-spacing:-0.4px");
	});

	it("leaves Arabic untracked", async () => {
		const { html } = await renderEmail({ ...SAMPLES.hello, locale: "ar" });
		expect(html).not.toContain("letter-spacing");
	});
});
