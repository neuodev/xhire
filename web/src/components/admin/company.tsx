import type { OrgId } from "@xhire/common";
import type { Balance } from "@xhire/db/schemas";
import { useTranslations } from "next-intl";

import { GrantForm } from "@/components/admin/grant";
import { Money } from "@/components/billing/money";
import { Section } from "@/components/common/section";
import type { Member } from "@/server/companies";

/**
 * A company's credit as our admins see it: what is available, the balance and what pending
 * charges hold, then the form giving it free credit.
 */
export function CompanyCredit({ companyId, balance }: { companyId: OrgId; balance: Balance }) {
	const t = useTranslations("admin.company");
	return (
		<Section title={t("credit")}>
			<dl className="grid grid-cols-1 gap-4 sm:grid-cols-3">
				<Figure label={t("available")} piastres={balance.available} />
				<Figure label={t("balance")} piastres={balance.balance} />
				<Figure label={t("held")} piastres={balance.held} />
			</dl>
			<GrantForm companyId={companyId} />
		</Section>
	);
}

/** One of the credit's figures: its name, and the amount. */
function Figure({ label, piastres }: { label: string; piastres: number }) {
	return (
		<div className="flex flex-col gap-1">
			<dt className="text-body-sm text-mute">{label}</dt>
			<dd className="text-heading-md text-ink">
				<Money piastres={piastres} />
			</dd>
		</div>
	);
}

/** The people in the company: each one's name, email and role there. */
export function Members({ members }: { members: Member[] }) {
	const t = useTranslations("admin.company");
	return (
		<Section title={t("members")}>
			<ul className="flex flex-col">
				{members.map((member) => (
					<MemberItem key={member.userId} member={member} />
				))}
			</ul>
		</Section>
	);
}

function MemberItem({ member }: { member: Member }) {
	const t = useTranslations("admin.company");
	return (
		<li className="flex items-center justify-between gap-4 border-b border-hairline py-3 last:border-b-0">
			<span className="flex min-w-0 flex-col gap-0.5">
				<span className="truncate text-label-sm text-ink">
					<Name name={member.name} />
				</span>
				<Email email={member.email} />
			</span>
			<span className="shrink-0 text-body-sm text-mute">{t(`roles.${roleKey(member.role)}`)}</span>
		</li>
	);
}

/** The member's name; one whose account has none yet says so. */
function Name({ name }: { name: string | null }) {
	const t = useTranslations("admin.company");
	if (name === null) return <span className="text-mute">{t("noName")}</span>;
	return <bdi>{name}</bdi>;
}

function Email({ email }: { email: string | null }) {
	if (email === null) return null;
	return <span className="truncate text-body-sm text-mute">{email}</span>;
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
