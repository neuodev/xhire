import { route } from "@xhire/common";
import Link from "next/link";
import { getTranslations } from "next-intl/server";

import { Email } from "@/components/landing/email";
import { SECTIONS } from "@/components/landing/header";
import { Language } from "@/components/landing/language";
import { Logo } from "@/components/logo";

/** The inbox visitors write to, and recruiters to add credit (components/billing/credit.tsx). */
export const SUPPORT = "support@xhire.net";

/** A footer link: where it goes, what it reads, and its analytics id. */
type Item = { href: string; label: string; track: string };

/** The landing page's booking section, from wherever the footer is (the blog too). */
const DEMO = `${route("home")}#demo`;

/**
 * DESIGN.md's footer, in two rows. Above, what we are at the start (the logo over our tagline)
 * and the links at the end, in two even columns side by side: the landing page's sections with
 * the way in, and how to reach us. Below, the year and our privacy policy at the start, and the
 * language at the end. On phones the brand sits over the columns. Neither the blog nor sign in
 * and sign up is linked here or in the top bar: the blog is reached from search and the sitemap,
 * sign in from the dashboard.
 *
 * Every link is here once: the demo section is Contact's "Talk to the team", not a section too.
 */
export async function Footer() {
	const t = await getTranslations();

	/** The page's sections but the demo, then the waitlist. */
	const product: Item[] = [
		...SECTIONS.filter((id) => id !== "demo").map((id) => ({
			href: `${route("home")}#${id}`,
			label: t(`home.sections.${id}`),
			track: id,
		})),
		{ href: route("waitlist"), label: t("home.cta"), track: "join-waitlist" },
	];

	return (
		<footer className="border-t border-hairline">
			<div className="mx-auto flex max-w-6xl flex-col gap-16 px-6 pt-16 pb-8">
				<div className="flex flex-col gap-12 lg:flex-row lg:justify-between">
					<Brand />
					<div className="grid grid-cols-2 gap-x-16 gap-y-10">
						<Column title={t("footer.product")} items={product} />
						<Contact />
					</div>
				</div>
				<div className="flex items-center justify-between gap-4 text-body-sm text-mute">
					<div className="flex items-center gap-6">
						<span>{t("footer.rights", { year: new Date().getFullYear() })}</span>
						<Link href={route("privacy")} data-track="privacy" className="hover:text-ink">
							{t("footer.privacy")}
						</Link>
					</div>
					<Language />
				</div>
			</div>
		</footer>
	);
}

/**
 * The logo, home, over our tagline. The tagline's `<line>`s break it in the hero; in this
 * narrow column they run on as one paragraph.
 */
async function Brand() {
	const t = await getTranslations();
	return (
		<div className="flex max-w-sm flex-col items-start gap-4">
			<Link href={route("home")} aria-label={t("logo.home")} data-track="home">
				<Logo className="text-xl" />
			</Link>
			<p className="text-body-md text-body">
				{t.rich("home.tagline", { line: (chunks) => chunks })}
			</p>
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

/** A real inbox to write to, copied with a click, the contact form, and the call to book. */
async function Contact() {
	const t = await getTranslations();

	return (
		<div className="flex flex-col gap-3">
			<span className="text-label-sm text-ink">{t("footer.contact")}</span>
			<Email address={SUPPORT} />
			<ItemLink item={{ href: route("contact"), label: t("footer.message"), track: "contact" }} />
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
