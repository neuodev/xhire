"use client";

import type { OrgId } from "@xhire/common";
import { CircleUser } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useState } from "react";

import { ListNone, ListRows, RowName, RowText, rowVariants } from "@/components/common/list";
import { NextPage } from "@/components/jobs/paging";
import { loadMembers } from "@/server/admin";
import type { Member, MemberPage } from "@/server/companies";

/**
 * A company's members, as a Linear list across the page: one 36px row per person, the first page from
 * the server, each next one loading as the list's end scrolls into view.
 *
 *   ◯  Ahmed Ghait   me@ahmedghait.com                                    Admin
 */
export function MemberList({ companyId, initial }: { companyId: OrgId; initial: MemberPage }) {
	const t = useTranslations("admin.company");
	const [members, setMembers] = useState(initial.members);
	const [next, setNext] = useState(initial.next);

	/** The same function while the company is, so NextPage does not watch the end afresh. */
	const load = useCallback((from: string) => loadMembers({ companyId, from }), [companyId]);

	/** Adds the next page's members under those shown, and where the page after it starts. */
	function append(page: MemberPage) {
		setMembers((current) => [...current, ...pickNewMembers(current, page.members)]);
		setNext(page.next);
	}

	if (members.length === 0) return <ListNone text={t("noMembers")} />;
	return (
		<ListRows>
			{members.map((member) => (
				<MemberItem key={member.userId} member={member} />
			))}
			<NextPage
				key={next}
				from={next}
				load={load}
				onLoad={append}
				label={t("loading")}
				look="list"
			/>
		</ListRows>
	);
}

/**
 * The page's members not shown yet. Clerk pages by offset, so someone joining while the list is
 * scrolled pushes the last one read into the next page:
 *   shown [a, b], page [b, c] → [c]
 */
function pickNewMembers(shown: Member[], page: Member[]): Member[] {
	const seen = new Set(shown.map((member) => member.userId));
	return page.filter((member) => !seen.has(member.userId));
}

/** A person's row: their name, their email in grey, and their role at its end. */
function MemberItem({ member }: { member: Member }) {
	const t = useTranslations("admin.company");

	/** What the row is named: an account with no name yet says so. */
	const name = member.name === null ? t("noName") : member.name;
	return (
		<li className={rowVariants()}>
			<CircleUser className="size-4 shrink-0 text-mute" aria-hidden />
			<RowText name={<RowName>{name}</RowName>}>{member.email}</RowText>
			<span className="shrink-0 text-body-sm text-mute">{t(`roles.${roleKey(member.role)}`)}</span>
		</li>
	);
}

/**
 * Clerk's role as the key of its label: its admins and its members; a custom role we did not
 * name reads as a member.
 *   "org:admin" → admin   "org:member" → member   "org:recruiter" → member
 */
function roleKey(role: string): "admin" | "member" {
	if (role === "org:admin") return "admin";
	return "member";
}
