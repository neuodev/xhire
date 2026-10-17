import { describe, expect, it } from "vitest";
import type { EmailProps } from "@/templates";

describe("EmailProps", () => {
	it("asks each template for what it needs, and nothing more", () => {
		const emails: EmailProps[] = [
			// @ts-expect-error hello takes no link
			{ template: "hello", locale: "en", name: "Sara", link: "https://xhire.net" },
		];
		expect(emails).toHaveLength(1);
	});
});
