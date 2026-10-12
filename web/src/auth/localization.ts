import { arSA, enUS } from "@clerk/localizations";
import { getTranslations } from "next-intl/server";

/**
 * Clerk's own strings in the visitor's language, with our placeholders on top. Clerk's Arabic
 * pack leaves its placeholders out, and Clerk fills the gaps in English; its English ones are
 * instructions ("Enter your email address") where ours are samples of what goes in the field.
 */
export async function clerkLocalization(locale: string) {
	const t = await getTranslations("clerk");
	return {
		...(locale === "en" ? enUS : arSA),
		formFieldInputPlaceholder__emailAddress: t("emailPlaceholder"),
		formFieldInputPlaceholder__emailAddress_username: t("emailPlaceholder"),
		formFieldInputPlaceholder__password: t("passwordPlaceholder"),
		formFieldInputPlaceholder__signUpPassword: t("passwordPlaceholder"),
		formFieldInputPlaceholder__firstName: t("firstNamePlaceholder"),
		formFieldInputPlaceholder__lastName: t("lastNamePlaceholder"),
		formFieldInputPlaceholder__username: t("usernamePlaceholder"),
		formFieldInputPlaceholder__phoneNumber: t("phonePlaceholder"),
	};
}
