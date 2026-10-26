import { route } from "@xhire/common";
import { Mail } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";

import { SECTIONS } from "@/components/landing/header";
import { Language } from "@/components/landing/language";
import { Logo } from "@/components/logo";

/** The inbox visitors write to. */
const SUPPORT = "support@xhire.net";

/** A footer link: where it goes, what it reads, and its analytics id. */
type Item = { href: string; label: string; track: string };

/** The landing page's booking section, from wherever the footer is (the blog too). */
const DEMO = `${route("home")}#demo`;

/**
 * DESIGN.md's footer, in two rows. Above, what we are at the start (the logo over our tagline)
 * and the links at the end, in even columns side by side: the landing page's sections and the
 * blog, the ways in, and how to reach us. Below, the year at the start and the language at the
 * end. On phones the brand sits over the columns, which wrap two to a row.
 *
 * Every link is here once: the demo section is Contact's "Talk to the team", not a section too.
 */
export async function Footer() {
	const t = await getTranslations();

	/** The page's sections but the demo, then the blog; and the two ways in. */
	const product: Item[] = [
		...SECTIONS.filter((id) => id !== "demo").map((id) => ({
			href: `${route("home")}#${id}`,
			label: t(`home.sections.${id}`),
			track: id,
		})),
		{ href: route("blog"), label: t("blog.title"), track: "blog" },
	];
	const account: Item[] = [
		{ href: route("waitlist"), label: t("home.cta"), track: "join-waitlist" },
		{ href: route("signIn"), label: t("home.signIn"), track: "sign-in" },
	];

	return (
		<footer className="border-t border-hairline">
			<div className="mx-auto flex max-w-6xl flex-col gap-16 px-6 pt-16 pb-8">
				<div className="flex flex-col gap-12 lg:flex-row lg:justify-between">
					<Brand />
					<div className="grid grid-cols-2 gap-x-16 gap-y-10 sm:grid-cols-3">
						<Column title={t("footer.product")} items={product} />
						<Column title={t("footer.account")} items={account} />
						<Contact />
					</div>
				</div>
				<div className="flex items-center justify-between gap-4 text-body-sm text-mute">
					<span>{t("footer.rights", { year: new Date().getFullYear() })}</span>
					<Language />
				</div>
			</div>
		</footer>
	);
}

/** The logo, home, over our tagline. */
async function Brand() {
	const t = await getTranslations();
	return (
		<div className="flex max-w-sm flex-col items-start gap-4">
			<Link href={route("home")} aria-label={t("logo.home")} data-track="home">
				<Logo className="text-xl" />
			</Link>
			<p className="text-body-md text-body">{t("home.tagline")}</p>
		</div>
	);
}

/** A titled column of links. */
function Column({ title, items }: { title: string; items: Item[] }) {
	return (
		<nav aria-label={title} className="flex flex-col gap-3">
			<span className="text-label-sm text-ink">{title}</span>
			{items.map((item) => (
				<ItemLink key={item.href} item={item} />
			))}
		</nav>
	);
}

/** One link in a column. */
function ItemLink({ item }: { item: Item }) {
	return (
		<Link
			href={item.href}
			data-track={item.track}
			className="w-fit text-body-md text-body hover:text-ink"
		>
			{item.label}
		</Link>
	);
}

/** A real inbox to write to, and the call to book. */
async function Contact() {
	const t = await getTranslations();

	return (
		<div className="flex flex-col gap-3">
			<span className="text-label-sm text-ink">{t("footer.contact")}</span>
			<a
				href={`mailto:${SUPPORT}`}
				dir="ltr"
				data-track="email-support"
				className="flex w-fit items-center gap-2 text-body-md text-body hover:text-ink"
			>
				<Mail className="size-4 text-mute" aria-hidden />
				{SUPPORT}
			</a>
			<Link
				href={DEMO}
				data-track="book-demo"
				className="w-fit text-body-md text-body hover:text-ink"
			>
				{t("footer.call")}
			</Link>
		</div>
	);
}
