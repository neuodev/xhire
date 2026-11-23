import { models } from "@xhire/db/worker";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { requireRecruiter } from "@/auth/recruiter";
import { LeaveCompany } from "@/components/members/leave";
import { PagedMemberList } from "@/components/members/list";
import { CompanyDetails } from "@/components/organizations/details";
import { Preferences } from "@/components/preferences";
import { type SettingsTab, SettingsTabSchema } from "@/components/recruiters/tab";
import { SettingsTabSkeleton, SettingsTabs } from "@/components/recruiters/tabs";
import { Sessions } from "@/components/sessions";
import { Settings } from "@/components/settings";
import { cancelInvitation, invite } from "@/server/invitations";
import { leaveOrganization, loadMembers, removeMember, setRole } from "@/server/members";
import { updateOrganization } from "@/server/organizations";

/**
 * The recruiter's settings, a tab at a time (?tab=): Account (the platform's language and theme,
 * the browsers signed in and the apps connected) and Company (its details and members). Only the
 * open tab is read, in a boundary keyed by it, so a tab switch shows its skeleton at once, which
 * `loading.tsx` does not do when only the query changes. Nothing is awaited here but the address.
 */
export default async function SettingsPage({
	searchParams,
}: {
	/** The page's query: the open tab (?tab=company). */
	searchParams: Promise<{ tab?: string }>;
}) {
	/** The tab the address asks for: none, or an unknown one, is Account. */
	const tab = SettingsTabSchema.parse((await searchParams).tab);
	const t = await getTranslations("settings");
	return (
		<Settings title={t("title")} tabs={<SettingsTabs />}>
			<Suspense key={tab} fallback={<SettingsTabSkeleton tab={tab} />}>
				<OpenTab tab={tab} />
			</Suspense>
		</Settings>
	);
}

/** The tab asked for. */
function OpenTab({
	tab,
}: {
	/** The tab the address asks for. */
	tab: SettingsTab;
}) {
	if (tab === "company") return <Company />;
	return <Account />;
}

/** The recruiter's own settings. */
async function Account() {
	await requireRecruiter();
	return (
		<>
			<Preferences />
			<Sessions />
		</>
	);
}

/**
 * The company the recruiter works in: its details, its members and invitations, and leaving it. The
 * layout found the company, so one gone since is a 404.
 */
async function Company() {
	const recruiter = await requireRecruiter();
	/**
	 * The company, the first page of its members, its invitations waiting (never more than 50) and
	 * how many admins it has across every page, side by side.
	 */
	const [company, first, invitations, admins] = await Promise.all([
		models.organizations.read(recruiter.orgId),
		loadMembers(null),
		models.invitations.listForOrg(recruiter.orgId),
		models.members.countAdmins(recruiter.orgId),
	]);
	if (company === null) notFound();
	/** Whether the recruiter runs its team: edits it, invites, and changes others' roles. */
	const admin = recruiter.role === "admin";

	/**
	 * Whether the recruiter is its only admin, who can't leave:
	 *   admins Galal, Omar; Galal viewing → false;  admin Galal alone → true;  a member → false
	 */
	const last = admin && admins === 1;
	return (
		<>
			<CompanyDetails company={company} admin={admin} updateOrganization={updateOrganization} />
			<PagedMemberList
				first={first}
				loadMembers={loadMembers}
				invitations={invitations}
				me={recruiter.userId}
				admin={admin}
				company={company.name}
				setRole={setRole}
				removeMember={removeMember}
				invite={invite}
				cancelInvitation={cancelInvitation}
			/>
			<LeaveCompany company={company.name} last={last} leaveOrganization={leaveOrganization} />
		</>
	);
}
