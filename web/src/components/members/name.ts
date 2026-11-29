import type { Member } from "@xhire/db/schemas";
import { useTranslations } from "next-intl";

/**
 * What a member is called in a list of members: their first and last names joined, as far as they
 * gave them, or "No name" with neither:
 *   ("Galal", "Mohamed") → "Galal Mohamed";  ("Galal", null) → "Galal";  (null, null) → "No name"
 */
export function useMemberName(member: Member): string {
	const t = useTranslations("admin.company");
	/** The names they gave, first then last: ("Galal", null) → ["Galal"]. */
	const parts = [member.firstName, member.lastName].filter((part) => part !== null);
	if (parts.length === 0) return t("noName");
	return parts.join(" ");
}
