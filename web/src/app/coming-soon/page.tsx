import { route } from "@xhire/common";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { hasEarlyAccess } from "@/auth/access";
import { requireMember } from "@/auth/recruiter";
import { ButtonLink } from "@/components/common/button";
import { Logo, Trace } from "@/components/logo";

/** The tab's title: "You're on the waitlist". */
export async function generateMetadata(): Promise<Metadata> {
	const t = await getTranslations("comingSoon");
	return { title: t("title") };
}

/**
 * Where recruiters wait once their company is set up, until launch: the mark, their place on
 * the waitlist, and the way home. Every recruiter page sends them here unless they have early
 * access (see auth/access.ts), and this page sends those who do on to their jobs. Signed-out visitors
 * go to sign-in, candidates to their jobs, and recruiters who have not set up their company yet
 * to onboarding (see requireMember).
 */
export default async function ComingSoon() {
	/** Those already in go straight to their jobs. */
	const { userId } = await requireMember();
	if (await hasEarlyAccess(userId)) redirect(route("rJobs"));

	const t = await getTranslations("comingSoon");
	const logo = await getTranslations("logo");

	return (
		<div className="flex min-h-dvh flex-col">
			<header className="mx-auto flex h-16 w-full max-w-6xl items-center border-b border-hairline px-6">
				<Link href={route("home")} aria-label={logo("home")} data-track="home">
					<Logo className="text-xl" />
				</Link>
			</header>
			<main className="flex flex-1 flex-col items-center justify-center px-6 pt-16 pb-24 text-center">
				<Trace className="mb-10 h-26" />
				<h1 className="text-heading-lg text-ink sm:text-display-xl sm:leading-[1.2]">
					{t("title")}
				</h1>
				<p className="mt-4 max-w-md text-body-lg text-body">{t("description")}</p>
				<ButtonLink
					href={route("home")}
					variant="secondary"
					size="lg"
					track="home"
					className="mt-8"
				>
					{t("home")}
				</ButtonLink>
			</main>
		</div>
	);
}
