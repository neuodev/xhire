import { cx } from "class-variance-authority";
import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { Skeleton } from "@/components/common/skeleton";

/** A step of the breadcrumb; the last one is the page itself. */
export type Crumb = { label: string; href?: string };

/**
 * DESIGN.md's nav-bar across the top of a dashboard page, the head of its panel (shell.tsx):
 * where the page sits, and its actions at the end. It stays put while the page scrolls under it.
 */
export function Navbar({ crumbs, children }: { crumbs: readonly Crumb[]; children?: ReactNode }) {
	const t = useTranslations("navbar");

	return (
		<header className={BAR}>
			<nav aria-label={t("breadcrumbs")} className="min-w-0">
				<ol className={CRUMBS}>
					{crumbs.map((crumb, index) => (
						<CrumbItem key={crumb.label} crumb={crumb} last={index === crumbs.length - 1} />
					))}
				</ol>
			</nav>
			<div className="flex shrink-0 items-center gap-2">{children}</div>
		</header>
	);
}

/**
 * The bar itself, the navbar and its skeleton alike: Linear's 44px header (DESIGN.md §6), on the
 * panel's surface, its 0.5px rule under it in the panel's edge colour. What sticks under it (a
 * list's group row, a document's properties) sits at its height, top-11.
 */
const BAR =
	"sticky top-0 z-10 flex h-11 shrink-0 items-center justify-between gap-4 border-b-[0.5px] border-panel-edge bg-panel px-6";

/** The row of crumbs, the navbar and its skeleton alike: Linear's breadcrumb, 13px in weight 500. */
const CRUMBS = "flex min-w-0 items-center gap-2 text-ui-label";

/**
 * The navbar while its page loads, drawn as the navbar is: the same bar, and its crumbs with
 * their separators, and its actions at the end (`children`). A crumb the loading page knows
 * already (a fixed one, "Jobs") shows as it will; one it does not (a job's title, an applicant's
 * name) is a skeleton in its place, null.
 *
 *   <NavbarSkeleton crumbs={[{ label: t("sidebar.jobs") }, null, null]} />
 *   Jobs › ▭▭▭▭ › ▭▭▭▭
 */
export function NavbarSkeleton({
	crumbs,
	children,
}: {
	crumbs: readonly (Crumb | null)[];
	children?: ReactNode;
}) {
	return (
		<div aria-hidden className={BAR}>
			<ol className={CRUMBS}>
				<CrumbSkeletons crumbs={crumbs} />
			</ol>
			<div className="flex shrink-0 items-center gap-2">{children}</div>
		</div>
	);
}

/** One CrumbSkeleton per crumb, the last marked so; a crumb's place is its key, as it never moves. */
function CrumbSkeletons({ crumbs }: { crumbs: readonly (Crumb | null)[] }) {
	return crumbs.map((crumb, place) => (
		// biome-ignore lint/suspicious/noArrayIndexKey: the crumbs keep their places while the page loads.
		<CrumbSkeleton key={place} crumb={crumb} last={place === crumbs.length - 1} />
	));
}

/** One crumb while its page loads, the chevron after it unless it is the last. */
function CrumbSkeleton({ crumb, last }: { crumb: Crumb | null; last: boolean }) {
	return (
		<li className="flex min-w-0 items-center gap-2">
			<CrumbSkeletonLabel crumb={crumb} last={last} />
			<Separator show={!last} />
		</li>
	);
}

/** A known crumb as the navbar shows it, without its link; an unknown one as a skeleton. */
function CrumbSkeletonLabel({ crumb, last }: { crumb: Crumb | null; last: boolean }) {
	if (crumb === null) return <Skeleton className="h-4 w-28" />;
	return (
		<span dir="auto" className={cx("truncate", last ? "text-ink" : "text-body")}>
			{crumb.label}
		</span>
	);
}

/** One crumb of the trail, the chevron after it unless it is the last. */
function CrumbItem({ crumb, last }: { crumb: Crumb; last: boolean }) {
	return (
		<li className="flex min-w-0 items-center gap-2">
			<CrumbLabel crumb={crumb} last={last} />
			<Separator show={!last} />
		</li>
	);
}

/**
 * A crumb's label: the page itself (the last) and a crumb with nowhere to go as text in ink, the
 * page marked current; any other a link back to its page, in grey until hovered.
 */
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

/**
 * The chevron after a crumb, as Linear's breadcrumb (DESIGN.md §6), pointing toward the crumb
 * after it: right in English, left in Arabic; none after the last.
 */
function Separator({ show }: { show: boolean }) {
	if (!show) return null;
	return <ChevronRight aria-hidden className="size-3.5 shrink-0 text-faint rtl:rotate-180" />;
}
