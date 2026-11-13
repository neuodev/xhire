import { route } from "@xhire/common";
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
 * have no early access yet: they are waiting already, so it opens joined for them.
 */
export default async function JoinPage() {
	return (
		<div className="flex min-h-dvh flex-col">
			<Join joined={await isWaiting()} />
		</div>
	);
}

/**
 * Whether the visitor is a recruiter whose company is set up, waiting for early access. One who
 * has it goes on to their jobs.
 */
async function isWaiting(): Promise<boolean> {
	const signedIn = await auth();
	if (signedIn === null || signedIn.session.orgId === null) return false;
	const admitted = await hasEarlyAccess(signedIn.user.id);
	if (admitted) redirect(route("rJobs"));
	return true;
}
