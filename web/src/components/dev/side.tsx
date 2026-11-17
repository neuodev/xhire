"use client";

/**
 * Development tools only (auth/preview.ts): the palette commands (⌘K) switching between the two
 * sides of an application, on preview only between accounts on its allowlist (server/accounts.ts),
 * landing on the same application from the other side, never buttons on the page:
 *   the recruiter's applicant page → "View the application as the candidate": signs in as the
 *     applicant, to /c/applications/:id;
 *   the candidate's application page → "View the application as the recruiter": signs in as the
 *     recruiter who created the job, in its organization, to /r/jobs/:id/applicants/:applicationId.
 * Each signs the one signed in now out first.
 */

import { useAuth } from "@clerk/nextjs";
import type { ApplicationId, JobId } from "@xhire/common";
import { useTranslations } from "next-intl";

import { useCommand, useDevTools } from "@/components/dev/commands";
import { candidateSignInUrl, recruiterSignInUrl } from "@/server/accounts";

/**
 * The application the page shows, and from whose side: the recruiter's page knows the job and the
 * application, the candidate's the application alone.
 */
type Side =
	| { side: "recruiter"; jobId: JobId; applicationId: ApplicationId }
	| { side: "candidate"; applicationId: ApplicationId };

/** The command switching to the other side, registered while the page is open; nothing where the development tools are off. */
export function SideCommand({ target }: { target: Side }) {
	const devTools = useDevTools();
	if (!devTools) return null;
	return <Command target={target} />;
}

/**
 * Registers the command, which asks the server for the other side's sign-in link (a single-use
 * token, then the application's page on that side), and goes there once signed out.
 */
function Command({ target }: { target: Side }) {
	const t = useTranslations("commands");
	const { signOut } = useAuth();
	const other = otherSide(target);
	useCommand({
		id: `view-as-${other}`,
		section: "account",
		label: t(LABELS[other]),
		run: async () => signOut({ redirectUrl: await signInUrl(target) }),
	});
	return null;
}

/** Each command's label, in commands, by the side it switches to. */
const LABELS = {
	candidate: "viewAsCandidate",
	recruiter: "viewAsRecruiter",
} as const satisfies Record<Side["side"], string>;

/** The side the command switches to: the recruiter's page switches to the candidate, and back. */
function otherSide(target: Side): Side["side"] {
	if (target.side === "recruiter") return "candidate";
	return "recruiter";
}

/** The other side's sign-in link, from the server, given the application alone. */
function signInUrl(target: Side): Promise<string> {
	if (target.side === "recruiter")
		return candidateSignInUrl({ jobId: target.jobId, applicationId: target.applicationId });
	return recruiterSignInUrl(target.applicationId);
}
