import { describe, expect, it } from "vitest";

import { buildSlate } from "@/video/marks";

describe("buildSlate", () => {
	it("draws the photo in the circle, and the name under it", () => {
		const slate = buildSlate({ name: "Galal", photo: "data:image/png;base64,AAAA" });

		expect(slate).toContain('href="data:image/png;base64,AAAA"');
		expect(slate).toContain('clip-path="url(#circle)"');
		expect(slate).toContain(">Galal</text>");
	});

	it("leaves a plain circle and no text with neither", () => {
		const slate = buildSlate({ name: null, photo: null });

		expect(slate).not.toContain("<image");
		expect(slate).not.toContain("<text");
	});

	it("escapes a name, so it cannot break the picture", () => {
		expect(buildSlate({ name: "A & <B>", photo: null })).toContain(">A &amp; &lt;B&gt;</text>");
	});
});
