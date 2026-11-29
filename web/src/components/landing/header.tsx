/** The landing page's top bar (Header): the logo, its sections' links, and the way in. */
import { route } from "@xhire/common";
import Link from "next/link";
import { getTranslations } from "next-intl/server";

import { auth } from "@/auth/session";
import { ButtonLink } from "@/components/common/button";
import { Language } from "@/components/landing/language";
import { Logo } from "@/components/logo";

/** The page's sections, in the order they appear, each linked by its id (here and in the footer). */
export const SECTIONS = ["video", "how", "pricing", "demo"] as const;

/** The sections the top bar links to: all but "how", which only the footer links to. */
const LINKED = SECTIONS.filter((section) => section !== "how");

/**
 * The landing page's top bar, in Vercel's shape: it stays at the top while the page scrolls
 * under its blur. Three columns keep the section links centred whatever the width of the logo
 * and the buttons beside them: the logo at the start, the links in the middle, and at the end
 * the language switch and the way in. On phones the links hide, leaving the logo and the way in.
 */
export async function Header() {
	const logo = await getTranslations("logo");

	return (
		<header className="sticky top-0 z-50 border-b border-hairline bg-canvas/80 backdrop-blur-md backdrop-saturate-150">
			<div className="mx-auto grid h-16 max-w-6xl grid-cols-[1fr_auto_1fr] items-center gap-4 px-6">
				<Link
					href={route("home")}
					aria-label={logo("home")}
					data-track="home"
					className="justify-self-start"
				>
					<Logo className="text-xl" />
				</Link>
				<Sections />
				<div className="flex items-center gap-2 justify-self-end">
					<Language />
					<Entry />
				</div>
			</div>
		</header>
	);
}

/**
 * The landing page's sections the top bar links to (`LINKED`). A section's link names the
 * landing page, so it leads there from the blog too, and only scrolls on the landing page
 * itself.
 */
async function Sections() {
	const t = await getTranslations("home.sections");

	return (
		<nav className="hidden items-center gap-1 md:flex">
			{LINKED.map((section) => (
				<Section
					key={section}
					href={`${route("home")}#${section}`}
					track={section}
					label={t(section)}
				/>
			))}
		</nav>
	);
}

/** One link in the top bar: a pill that fills on hover. */
function Section({
	href,
	track,
	label,
}: {
	/** Where it leads: the landing page at the section, "/#pricing". */
	href: string;
	/** Its analytics id, the section's: "pricing". */
	track: string;
	/** Its text, the section's name in the page's language. */
	label: string;
}) {
	return (
		<Link
			href={href}
			data-track={track}
			className="rounded-pill px-3 py-1.5 text-body-md text-body transition-colors hover:bg-hairline-soft hover:text-ink"
		>
			{label}
		</Link>
	);
}

/**
 * Signed out: the waitlist as the one dark button (it hides on phones, where the hero's own
 * button is a thumb away). Signed in: straight to the dashboard. No page links to sign in or
 * sign up; the dashboard sends a signed-out visitor there itself.
 */
async function Entry() {
	const t = await getTranslations("home");
	const session = await auth();
	/** Signed in: the dashboard, whatever their account. */
	if (session !== null) {
		return (
			<ButtonLink href={route("rJobs")} track="open-dashboard">
				{t("dashboard")}
			</ButtonLink>
		);
	}
	return (
		<ButtonLink href={route("waitlist")} track="join-waitlist" className="hidden sm:inline-flex">
			{t("cta")}
		</ButtonLink>
	);
}
