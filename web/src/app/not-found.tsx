/**
 * The 404 page, as Linear lays out its error pages: everything in the middle of a screen lit
 * faintly from the top, an illustration, the page's name, one muted line and the way back, with
 * our logo in the top corner where the page starts.
 */

import { route } from "@xhire/common";
import Link from "next/link";
import { getTranslations } from "next-intl/server";

import { ButtonLink } from "@/components/common/button";
import { Missing } from "@/components/common/missing";
import { Logo } from "@/components/logo";

/** Any URL that matches no route, and any page that calls notFound(). */
export default async function NotFound() {
	const t = await getTranslations("notFound");

	return (
		<main className="relative flex min-h-dvh flex-col items-center justify-center bg-linear-to-b from-canvas-elevated to-50% to-canvas px-8 py-16 text-center">
			<TopBar />
			<Missing />
			<h1 className="mt-6 font-medium text-body-lg text-ink">{t("title")}</h1>
			<p className="mt-3 text-body-md text-mute">{t("description")}</p>
			<ButtonLink href={route("home")} track="home" className="mt-6">
				{t("home")}
			</ButtonLink>
		</main>
	);
}

/** The bar across the top: our logo at the start, on the left in English and the right in Arabic. */
async function TopBar() {
	const logo = await getTranslations("logo");

	return (
		<header className="absolute inset-x-6 top-6 flex items-center">
			<Link href={route("home")} aria-label={logo("home")} data-track="logo">
				<Logo className="text-lg" />
			</Link>
		</header>
	);
}
