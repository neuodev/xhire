import type { Member } from "@xhire/db/schemas";
import { CircleUser } from "lucide-react";
import { useTranslations } from "next-intl";

import { ListNone, ListRows, RowName, RowText, rowVariants } from "@/components/common/list";
import { useMemberName } from "@/components/members/name";

/**
 * A company's members, as a Linear list across the page: one 36px row per person, the earliest to
 * join first, all at once, as a company's team is short.
 *
 *   ◯  Galal Mohamed   galal@xhire.net                                    Admin
 */
export function MemberList({ members }: { members: Member[] }) {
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
function MemberItem({ member }: { member: Member }) {
	const t = useTranslations("admin.company");
	const name = useMemberName(member);
	return (
		<li className={rowVariants()}>
			<CircleUser className="size-4 shrink-0 text-mute" aria-hidden />
			<RowText name={<RowName>{name}</RowName>}>{member.email}</RowText>
			<span className="shrink-0 text-body-sm text-mute">{t(`roles.${member.role}`)}</span>
		</li>
	);
}
