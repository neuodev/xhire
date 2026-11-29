import { useTranslations } from "next-intl";

import { FIELD_ERRORS } from "@/components/auth/schema";

/** The auth screens' field errors, as messages in the page's language (useFieldError). */

/**
 * A field's error as its message in the page's language, from the key the schema gives it;
 * nothing for none:
 *   "required" → "Enter your password.";  undefined → undefined
 */
export function useFieldError() {
	const t = useTranslations("auth.errors");
	return (key: string | undefined) => {
		/** The key, as one of the messages' own; none for no error or an unknown one. */
		const error = FIELD_ERRORS.find((known) => known === key);
		if (error === undefined) return undefined;
		return t(error);
	};
}
