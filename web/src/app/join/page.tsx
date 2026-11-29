import { route } from "@xhire/common";
import type { Membership, ReceivedInvitation, SignedIn, SignedInMember } from "@xhire/db/schemas";
import { models } from "@xhire/db/worker";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { hasEarlyAccess } from "@/auth/access";
import { signOut } from "@/auth/actions";
import { auth } from "@/auth/session";
import { JoinHeader } from "@/components/join/header";
import { Join } from "@/components/join/join";
import { acceptInvitation, declineInvitation, switchOrganization } from "@/server/organizations";
import { personOf } from "@/server/people";

/** A recruiter waiting on the waitlist: signed in, in a company that is set up. */
type Waiting = SignedIn & { member: SignedInMember };

/**
 * The tab's title: "Xhire is invite only", as it is, since it names Xhire already (`absolute`
 * skips the root layout's "… | Xhire").
 */
export async function generateMetadata(): Promise<Metadata> {
	const t = await getTranslations("join");
	return { title: { absolute: t("title") } };
}

/**
 * Where companies join the waitlist until launch (see auth/access.ts). The landing's call to
 * action leads here, and every recruiter page sends here those whose company is set up but who
 * have no early access yet: they are waiting already, so it opens joined for them, with the
 * invitations waiting for them under it, and a head (JoinHeader) to switch back to a company let
 * in or sign out, as nothing else leads them out of here.
 */
export default async function JoinPage() {
	const waiting = readWaiting(await auth());

	/** The invitations waiting for them and their companies: none for anyone else. */
	const [invitations, companies] = await Promise.all([
		readInvitations(waiting),
		readCompanies(waiting),
	]);

	return (
		<div className="flex min-h-dvh flex-col">
			<Header waiting={waiting} companies={companies} invitations={invitations} />
			<Join joined={waiting !== null} invitations={invitations} />
		</div>
	);
}

/**
 * The visitor, when they are a recruiter in a company that is set up, waiting for early access;
 * null for anyone else. One whose company has it goes on to their jobs.
 */
function readWaiting(
	/** Whoever is signed in on this browser; null for a visitor. */
	signedIn: SignedIn | null,
): Waiting | null {
	if (signedIn === null || signedIn.member === null) return null;
	if (hasEarlyAccess(signedIn.member)) redirect(route("rJobs"));
	return { ...signedIn, member: signedIn.member };
}

/** The invitations waiting for a recruiter on the waitlist, the newest first. */
async function readInvitations(
	/** The recruiter waiting; null for anyone else. */
	waiting: Waiting | null,
): Promise<ReceivedInvitation[]> {
	if (waiting === null) return [];
	return models.invitations.listForUser(waiting.user.id);
}

/** A recruiter on the waitlist's companies, the earliest joined first, for their switcher. */
async function readCompanies(
	/** The recruiter waiting; null for anyone else. */
	waiting: Waiting | null,
): Promise<Membership[]> {
	if (waiting === null) return [];
	return models.members.listForUser(waiting.user.id);
}

/**
 * The head for a recruiter on the waitlist: their companies' switcher, in the one this browser
 * works in, and their account; nothing for anyone else, who has no company to switch to.
 */
function Header({
	waiting,
	companies,
	invitations,
}: {
	/** The recruiter waiting; null for anyone else. */
	waiting: Waiting | null;
	/** Their companies, the earliest joined first. */
	companies: Membership[];
	/** The invitations waiting for them, the newest first. */
	invitations: ReceivedInvitation[];
}) {
	if (waiting === null) return null;
	/** The company this browser works in, which their session's member row says they are in. */
	const current = companies.find((company) => company.orgId === waiting.member.orgId);
	if (current === undefined) throw new Error("The session's company is not among the recruiter's");
	return (
		<JoinHeader
			switcher={{
				companies,
				current,
				invitations,
				switchOrganization,
				acceptInvitation,
				declineInvitation,
			}}
			account={{ person: personOf(waiting.user), signOut }}
		/>
	);
}
