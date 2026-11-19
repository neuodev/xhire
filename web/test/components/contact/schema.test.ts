import { describe, expect, it } from "vitest";

import { ContactSchema, MAX_MESSAGE_LENGTH } from "@/components/contact/schema";

/** A message as the form sends it, every field fine. */
const MESSAGE = {
	name: " Galal Mohamed ",
	email: " Galal@Xhire.net",
	message: " Can we see a demo? ",
	website: "",
};

/** Each field's error key, by field, for `values`. */
function readErrors(values: unknown) {
	const result = ContactSchema.safeParse(values);
	if (result.success) return {};
	return Object.fromEntries(result.error.issues.map((issue) => [issue.path.at(0), issue.message]));
}

describe("ContactSchema", () => {
	it("trims each field and keeps the email as we store it", () => {
		expect(ContactSchema.parse(MESSAGE)).toEqual({
			name: "Galal Mohamed",
			email: "galal@xhire.net",
			message: "Can we see a demo?",
			website: "",
		});
	});

	it("names what is missing or wrong in each field", () => {
		expect(readErrors({ ...MESSAGE, name: " ", email: "galal@xhire", message: " " })).toEqual({
			name: "nameRequired",
			email: "email",
			message: "messageRequired",
		});
	});

	it("takes a message of 2,000 characters, and refuses one longer", () => {
		const longest = "a".repeat(MAX_MESSAGE_LENGTH);
		expect(ContactSchema.safeParse({ ...MESSAGE, message: longest }).success).toBe(true);
		expect(readErrors({ ...MESSAGE, message: `${longest}a` })).toEqual({ message: "tooLong" });
	});
});
