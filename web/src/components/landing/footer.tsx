import { route } from "@xhire/common";
import { Mail } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";

import { ButtonLink } from "@/components/common/button";
import { SECTIONS } from "@/components/landing/header";
import { Language } from "@/components/landing/language";
import { Logo } from "@/components/logo";

const SUPPORT = "support@xhire.net";

type Item = { href: string; label: string; track: string };

/** The landing page's booking section, from wherever the footer is (the blog too). */
const DEMO = `${route("home")}#demo`;

/**
 * DESIGN.md's footer: what we are and a way to see it, the landing page's sections and the blog,
 * the ways in and how to reach us, over a bar with the year and the language.
 */
export async function Footer() {
	const t = await getTranslations();
	const product: Item[] = [
		...SECTIONS.map((id) => ({
			href: `${route("home")}#${id}`,
			label: t(`home.sections.${id}`),
			track: id,
		})),
		{ href: route("blog"), label: t("blog.title"), track: "blog" },
	];
	const account: Item[] = [
		{ href: route("signUp"), label: t("home.cta"), track: "join-waitlist" },
		{ href: route("signIn"), label: t("home.signIn"), track: "sign-in" },
	];

	return (
		<footer className="border-t border-hairline">
			<div className="mx-auto grid max-w-6xl gap-10 px-6 pt-16 pb-12 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr]">
				<div className="flex flex-col items-start gap-4">
					<Link href={route("home")} aria-label={t("logo.home")} data-track="home">
						<Logo className="text-xl" />
					</Link>
					<p className="max-w-xs text-body-md text-body">{t("footer.about")}</p>
					<ButtonLink href={DEMO} variant="secondary" track="book-demo">
						{t("home.sections.demo")}
					</ButtonLink>
				</div>
				<Column title={t("footer.product")} items={product} />
				<Column title={t("footer.account")} items={account} />
				<Contact />
			</div>
			<div className="mx-auto flex max-w-6xl items-center justify-between gap-4 border-t border-hairline px-6 py-4 text-body-sm text-mute">
				<span>{t("footer.rights", { year: new Date().getFullYear() })}</span>
				<div className="flex items-center gap-2">
					<Language />
					<span dir="ltr" className="font-mono">
						xhire.net
					</span>
				</div>
			</div>
		</footer>
	);
}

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

function ItemLink({ item }: { item: Item }) {
	return (
		<Link
			href={item.href}
			data-track={item.track}
			className="text-body-md text-body hover:text-ink"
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
			<Link href={DEMO} data-track="book-demo" className="text-body-md text-body hover:text-ink">
				{t("footer.call")}
			</Link>
		</div>
	);
}
