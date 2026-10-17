import { describe, expect, it } from "vitest";
import { hello } from "@/emails/hello";
import ar from "@/messages/ar.json";
import en from "@/messages/en.json";
import { renderEmail } from "@/render";

describe("renderEmail", () => {
	it("renders Arabic right to left, without letter-spacing", async () => {
		const { subject, html } = await renderEmail(hello, { locale: "ar", name: "سارة" });
		expect(subject).toBe(ar.hello.subject);
		expect(html).toContain('dir="rtl"');
		expect(html).toContain("https://assets.xhire.net/logo/ar.png");
		expect(html).toContain("أهلًا سارة");
		expect(html).not.toContain("letter-spacing");
	});

	it("renders English left to right, with letter-spacing", async () => {
		const { subject, html } = await renderEmail(hello, { locale: "en", name: "Sara" });
		expect(subject).toBe(en.hello.subject);
		expect(html).toContain('dir="ltr"');
		expect(html).toContain("https://assets.xhire.net/logo/en.png");
		expect(html).toContain("Hi Sara");
		expect(html).toContain("letter-spacing:-0.4px");
	});

	it("inlines every Tailwind class", async () => {
		const { html } = await renderEmail(hello, { locale: "en", name: "Sara" });
		expect(html).toContain("background-color:rgb(250,250,250)");
		expect(html).not.toContain("class=");
	});

	it("renders a plain-text body without tags", async () => {
		const { text } = await renderEmail(hello, { locale: "en", name: "Sara" });
		expect(text).toContain("Hi Sara");
		expect(text).not.toMatch(/<[a-z]/i);
	});
});
