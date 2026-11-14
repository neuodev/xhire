import { route } from "@xhire/common";
import type { ReceivedInvitation, SignedIn } from "@xhire/db/schemas";
import { models } from "@xhire/db/worker";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { hasEarlyAccess } from "@/auth/access";
import { auth } from "@/auth/session";
import { Join } from "@/components/join/join";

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
 * invitations waiting for them under it.
 */
export default async function JoinPage() {
	const signedIn = await auth();
	const joined = isWaiting(signedIn);
	const invitations = await readInvitations(signedIn);
	return (
		<div className="flex min-h-dvh flex-col">
			<Join joined={joined} invitations={invitations} />
		</div>
	);
}

/**
 * Whether the visitor is a recruiter in a company that is set up, waiting for early access. One
 * whose company has it goes on to their jobs.
 */
function isWaiting(signedIn: SignedIn | null): boolean {
	if (signedIn === null || signedIn.member === null) return false;
	if (hasEarlyAccess(signedIn.member)) redirect(route("rJobs"));
	return true;
}

/** The invitations waiting for a recruiter on the waitlist; none for anyone else. */
async function readInvitations(signedIn: SignedIn | null): Promise<ReceivedInvitation[]> {
	if (signedIn === null || signedIn.member === null) return [];
	return models.invitations.listForUser(signedIn.user.id);
}
