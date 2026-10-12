import Link from "next/link";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

/** A step of the breadcrumb; the last one is the page itself. */
export type Crumb = { label: string; href?: string };

/**
 * DESIGN.md's nav-bar across the top of a dashboard page: where the page sits, and its actions
 * at the end. It is as tall as the sidebar's head, so the two hairlines meet as one, and it
 * stays put while the page scrolls under it.
 */
export function Navbar({ crumbs, children }: { crumbs: readonly Crumb[]; children?: ReactNode }) {
	const t = useTranslations("navbar");

	return (
		<header className="sticky top-0 z-10 flex h-14 shrink-0 items-center justify-between gap-4 border-b border-hairline bg-canvas px-6">
			<nav aria-label={t("breadcrumbs")} className="min-w-0">
				<ol className="flex min-w-0 items-center gap-2 text-body-md">
					{crumbs.map((crumb, index) => (
						<CrumbItem key={crumb.label} crumb={crumb} last={index === crumbs.length - 1} />
					))}
				</ol>
			</nav>
			<div className="flex shrink-0 items-center gap-2">{children}</div>
		</header>
	);
}

function CrumbItem({ crumb, last }: { crumb: Crumb; last: boolean }) {
	return (
		<li className="flex min-w-0 items-center gap-2">
			<CrumbLabel crumb={crumb} last={last} />
			<Separator show={!last} />
		</li>
	);
}

function CrumbLabel({ crumb, last }: { crumb: Crumb; last: boolean }) {
	if (last || crumb.href === undefined)
		return (
			<span aria-current={last ? "page" : undefined} dir="auto" className="truncate text-ink">
				{crumb.label}
			</span>
		);
	return (
		<Link href={crumb.href} data-track="breadcrumb" className="truncate text-body hover:text-ink">
			{crumb.label}
		</Link>
	);
}

function Separator({ show }: { show: boolean }) {
	if (!show) return null;
	return (
		<span aria-hidden className="text-faint">
			/
		</span>
	);
}
