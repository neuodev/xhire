import { describe, expect, it } from "vitest";

import { buildSlate } from "@/video/marks";

describe("buildSlate", () => {
	it("draws the photo in the circle, and the name under it", async () => {
		const slate = await buildSlate({ name: "Galal", photo: "data:image/png;base64,AAAA" });

		expect(slate).toContain('href="data:image/png;base64,AAAA"');
		expect(slate).toContain('clip-path="url(#circle)"');
		expect(slate).toContain(">Galal</text>");
	});

	it("leaves a plain circle and no text with neither", async () => {
		const slate = await buildSlate({ name: null, photo: null });

		expect(slate).toContain('href=""');
		expect(slate).toContain("></text>");
	});

	it("escapes a name, so it cannot break the picture", async () => {
		const slate = await buildSlate({ name: "A & <B>", photo: null });

		expect(slate).toContain(">A &amp; &lt;B&gt;</text>");
	});

	it("keeps a $ in a name as it is", async () => {
		const slate = await buildSlate({ name: "A$&B", photo: null });

		expect(slate).toContain(">A$&amp;B</text>");
	});
});
