import { route } from "@xhire/common";
import Link from "next/link";
import { getTranslations } from "next-intl/server";

import { Logo } from "@/components/logo";

type Item = { href: string; label: string };

// DESIGN.md's footer: the logo home over what we are, the page's own sections, the ways in,
// and the year.
export async function Footer() {
	const t = await getTranslations();
	const product: Item[] = [
		{ href: "#how", label: t("journey.eyebrow") },
		{ href: "#pricing", label: t("pricing.eyebrow") },
		{ href: "#video", label: t("home.watch") },
	];
	const account: Item[] = [
		{ href: route("signUp"), label: t("home.cta") },
		{ href: route("signIn"), label: t("home.signIn") },
	];

	return (
		<footer className="border-t border-hairline">
			<div className="mx-auto flex max-w-6xl flex-col gap-10 px-6 pt-14 pb-10 sm:flex-row sm:justify-between">
				<div className="flex flex-col gap-3">
					<Link href={route("home")} aria-label={t("logo.home")} className="w-fit">
						<Logo className="text-xl" />
					</Link>
					<p className="max-w-xs text-body-md text-body">{t("footer.about")}</p>
				</div>
				<div className="flex gap-16">
					<Column title={t("footer.product")} items={product} />
					<Column title={t("footer.account")} items={account} />
				</div>
			</div>
			<div className="mx-auto flex max-w-6xl justify-between gap-4 border-t border-hairline px-6 py-6 text-body-sm text-mute">
				<span>{t("footer.rights", { year: new Date().getFullYear() })}</span>
				<span dir="ltr" className="font-mono">
					xhire.net
				</span>
			</div>
		</footer>
	);
}

function Column({ title, items }: { title: string; items: Item[] }) {
	return (
		<nav aria-label={title} className="flex flex-col gap-3">
			<span className="text-label-sm text-ink">{title}</span>
			{items.map((item) => (
				<Link key={item.href} href={item.href} className="text-body-md text-body hover:text-ink">
					{item.label}
				</Link>
			))}
		</nav>
	);
}
