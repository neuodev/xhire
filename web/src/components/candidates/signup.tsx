/**
 * The candidate side's ways in for a signed-out visitor: the prompt on a page of their own
 * (SignUpPrompt), and the sidebar's foot (SidebarFoot).
 */
import { route, type StaticRouteName } from "@xhire/common";
import { useTranslations } from "next-intl";
import { getTranslations } from "next-intl/server";

import { signOut } from "@/auth/actions";
import { routeBack } from "@/auth/back";
import { auth } from "@/auth/session";
import { AccountMenu } from "@/components/account";
import account from "@/components/candidates/drawings/account.svg";
import { ButtonLink } from "@/components/common/button";
import { Empty } from "@/components/common/empty";
import { Picture } from "@/components/common/picture";
import { personOf } from "@/server/people";

/**
 * What a signed-out visitor sees on a page holding someone's own information, under its navbar and
 * beside the same sidebar a candidate has: why it needs an account, the way to create one, and the
 * way to sign in, both of which come back to this page (`page`).
 */
export function SignUpPrompt({
	title,
	intro,
	page,
}: {
	/** What the page is, as its empty state's title. */
	title: string;
	/** Why it needs an account. */
	intro: string;
	/** The page, which signing up or in comes back to: "cApplications". */
	page: StaticRouteName;
}) {
	const t = useTranslations("sidebar");
	return (
		<Empty
			picture={<Picture src={account} />}
			title={title}
			intro={intro}
			action={
				<div className="flex items-center gap-2">
					<ButtonLink href={routeBack("signUp", route(page))} track="sign-up-prompt">
						{t("signUp")}
					</ButtonLink>
					<ButtonLink
						href={routeBack("signIn", route(page))}
						variant="secondary"
						track="sign-in-prompt"
					>
						{t("signIn")}
					</ButtonLink>
				</div>
			}
		/>
	);
}

/**
 * The candidate sidebar's foot: their account once signed in (AccountMenu); for a signed-out
 * visitor, the ways to create an account, or to sign in, and come back to the jobs.
 */
export async function SidebarFoot() {
	const signedIn = await auth();
	/** Signed in: their account, whose menu signs them out. */
	if (signedIn !== null) return <AccountMenu person={personOf(signedIn.user)} signOut={signOut} />;
	const t = await getTranslations("sidebar");
	return (
		<div className="flex flex-col gap-1">
			<ButtonLink href={routeBack("signUp", route("cJobs"))} track="sidebar-sign-up">
				{t("signUp")}
			</ButtonLink>
			<ButtonLink
				href={routeBack("signIn", route("cJobs"))}
				variant="ghost"
				track="sidebar-sign-in"
			>
				{t("signIn")}
			</ButtonLink>
		</div>
	);
}
