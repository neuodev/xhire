import { useTranslations } from "next-intl";

import { FIELD_ERRORS } from "@/components/auth/schema";

/**
 * A field's error as its message in the page's language, from the key the schema gives it;
 * nothing for none:
 *   "required" → "Enter your password.";  undefined → undefined
 */
export function useFieldError() {
	const t = useTranslations("auth.errors");
	return (key: string | undefined) => {
		const error = FIELD_ERRORS.find((known) => known === key);
		if (error === undefined) return undefined;
		return t(error);
	};
}
