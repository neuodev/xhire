import type { Member } from "@xhire/db/schemas";
import { CircleUser } from "lucide-react";
import { useTranslations } from "next-intl";

import { ListNone, ListRows, RowName, RowText, rowVariants } from "@/components/common/list";
import { useMemberName } from "@/components/members/name";

/** A company's members on its /admin page (MemberList), one row each. */

/**
 * A company's members, as a Linear list across the page: one 36px row per person, the earliest to
 * join first, all at once, as a company's team is short.
 *
 *   ◯  Galal Mohamed   galal@xhire.net                                    Admin
 */
export function MemberList({
	members,
}: {
	/** The company's members, the earliest to join first. */
	members: Member[];
}) {
	const t = useTranslations("admin.company");
	if (members.length === 0) return <ListNone text={t("noMembers")} />;
	return (
		<ListRows>
			{members.map((member) => (
				<MemberItem key={member.userId} member={member} />
			))}
		</ListRows>
	);
}

/** A person's row: their name, their email in grey, and their role at its end. */
function MemberItem({
	member,
}: {
	/** The person the row shows. */
	member: Member;
}) {
	const t = useTranslations("admin.company");
	/** Their full name, or their email while they have given none (members/name.ts). */
	const name = useMemberName(member);
	return (
		<li className={rowVariants()}>
			<CircleUser className="size-4 shrink-0 text-mute" aria-hidden />
			<RowText name={<RowName>{name}</RowName>}>{member.email}</RowText>
			<span className="shrink-0 text-body-sm text-mute">{t(`roles.${member.role}`)}</span>
		</li>
	);
}
