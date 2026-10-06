import { Show, SignInButton } from "@clerk/nextjs";
import { route } from "@xhire/common";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";

import { ButtonLink } from "@/components/common/button";
import { Logo } from "@/components/logo";
import { setLocale } from "@/i18n/actions";

// The landing page. The language switch is a form posting to a server action, so it works
// before hydration and without JavaScript.
export default async function Home() {
	const locale = await getLocale();
	const t = await getTranslations("home");

	return (
		<main className="mx-auto flex min-h-dvh max-w-3xl flex-col justify-center gap-6 px-6">
			<header className="flex items-center justify-between gap-4">
				<Logo className="text-xl" />
				<div className="flex items-center gap-4">
					<form action={setLocale.bind(null, locale === "ar" ? "en" : "ar")}>
						<button type="submit" className="text-sm text-neutral-500 hover:text-neutral-900">
							{t("switchLocale")}
						</button>
					</form>
					<Show when="signed-out">
						<SignInButton>
							<button type="button" className="text-sm font-medium">
								{t("signIn")}
							</button>
						</SignInButton>
					</Show>
					<Show when="signed-in">
						<Link href={route("rJobs")} className="text-sm font-medium">
							{t("dashboard")}
						</Link>
					</Show>
				</div>
			</header>
			<h1 className="text-4xl font-semibold leading-tight">{t("tagline")}</h1>
			<p className="text-lg text-neutral-600">{t("description")}</p>
			<ButtonLink href={route("signUp")} size="lg" className="w-fit">
				{t("cta")}
			</ButtonLink>
		</main>
	);
}
