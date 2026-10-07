import { Show, SignInButton } from "@clerk/nextjs";
import { route } from "@xhire/common";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";

import { Logo } from "@/components/logo";
import { setLocale } from "@/i18n/actions";

// The landing page's top bar: the logo, the language switch and the way in. The switch is a
// form posting to a server action, so it works before hydration and without JavaScript.
export async function Header() {
	const locale = await getLocale();
	const t = await getTranslations("home");
	const logo = await getTranslations("logo");

	return (
		<header className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 border-b border-hairline px-6">
			<Link href={route("home")} aria-label={logo("home")}>
				<Logo className="text-xl" />
			</Link>
			<nav className="flex items-center gap-4 text-body-md">
				<form action={setLocale.bind(null, locale === "ar" ? "en" : "ar")}>
					<button type="submit" className="text-body hover:text-ink">
						{t("switchLocale")}
					</button>
				</form>
				<Show when="signed-out">
					<SignInButton>
						<button type="button" className="font-medium text-ink">
							{t("signIn")}
						</button>
					</SignInButton>
				</Show>
				<Show when="signed-in">
					<Link href={route("rJobs")} className="font-medium text-ink">
						{t("dashboard")}
					</Link>
				</Show>
			</nav>
		</header>
	);
}
