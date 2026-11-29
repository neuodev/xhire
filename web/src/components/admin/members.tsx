"use client";

/** A company's members on its /admin page (MemberList), one row each, a page at a time. */
import type { OrgId } from "@xhire/common";
import type { Member, Page } from "@xhire/db/schemas";
import { CircleUser } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback } from "react";

import { ListNone, ListRows, RowName, RowText, rowVariants } from "@/components/common/list";
import { MoreRows } from "@/components/common/more";
import { Skeleton } from "@/components/common/skeleton";
import { useMemberName } from "@/components/members/name";
import { usePages } from "@/hooks/pages";
import { loadCompanyMembers } from "@/server/admin";

/**
 * MemberList, its members read a page at a time, as a team can grow without bound: the first page
 * from the server, each next one as the list's end scrolls into view (usePages, MoreRows).
 */
export function PagedMemberList({
	companyId,
	first,
}: {
	/** The company whose members are listed. */
	companyId: OrgId;
	/** The first page of its members, read on the server (server/companies.ts). */
	first: Page<Member>;
}) {
	/** Reads the page after a cursor (server/admin.ts), the same function while the company is. */
	const load = useCallback(
		(after: string | null) => loadCompanyMembers({ companyId, after }),
		[companyId],
	);
	const pages = usePages({ load, first });
	return (
		<>
			<MemberList members={pages.items} />
			<MoreRows pages={pages}>
				<Skeleton className="h-9 w-full rounded-[8px]" />
				<Skeleton className="h-9 w-4/5 rounded-[8px]" />
			</MoreRows>
		</>
	);
}

/**
 * A company's members, as a Linear list across the page: one 36px row per person, the earliest to
 * join first.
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
