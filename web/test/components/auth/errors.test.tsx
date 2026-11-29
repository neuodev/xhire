import { renderInEnglish } from "@test/intl";
import { describe, expect, it } from "vitest";

import { useFieldError } from "@/components/auth/errors";

/** A field's error as the form under it shows it, for the key its schema refused it with. */
function FieldError({ error }: { error: string | undefined }) {
	const message = useFieldError();
	return message(error);
}

describe("useFieldError", () => {
	it("says each error the auth forms know in the page's language", () => {
		expect(renderInEnglish(<FieldError error="email" />)).toBe(
			"Enter a full email, like galal@xhire.net.",
		);
		expect(renderInEnglish(<FieldError error="short" />)).toBe("At least 8 characters.");
	});

	it("says nothing for no error, or one it does not know", () => {
		expect(renderInEnglish(<FieldError error={undefined} />)).toBe("");
		expect(renderInEnglish(<FieldError error="already-member" />)).toBe("");
	});
});
