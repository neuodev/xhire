import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { Skeleton } from "@/components/common/skeleton";
import { type Crumb, NavbarSkeleton } from "@/components/navbar";

/**
 * The parts a page's loading.tsx builds its skeleton from, in the shape of the page on its way:
 * the navbar, the page's column and title, cards, and rows. A page shows its skeleton the moment
 * it is clicked (Next prefetches it), and its content replaces it once rendered.
 */

/** Keys for placeholder lines and rows, which have no ids of their own. */
const KEYS = ["one", "two", "three", "four", "five", "six"];

/** The widths of the page column, as the pages set them. */
const WIDTHS = { wide: "max-w-5xl", narrow: "max-w-3xl" } as const;

/**
 * A dashboard page while it loads: the navbar as the page draws it, with its crumbs, those known
 * already as text and the rest as skeletons, null (NavbarSkeleton), then the page's column with
 * a title and `children`. Screen readers hear that it is loading; the rest is hidden from them.
 */
export function PageSkeleton({
	crumbs,
	width = "wide",
	children,
}: {
	crumbs: readonly (Crumb | null)[];
	width?: keyof typeof WIDTHS;
	children: ReactNode;
}) {
	return (
		<>
			<NavbarSkeleton crumbs={crumbs} />
			<ColumnSkeleton width={width}>{children}</ColumnSkeleton>
		</>
	);
}

/** The page's column while it loads: its title, then `children`. */
function ColumnSkeleton({
	width = "wide",
	children,
}: {
	width?: keyof typeof WIDTHS;
	children: ReactNode;
}) {
	const t = useTranslations("loading");
	return (
		<section
			role="status"
			className={`mx-auto flex w-full ${WIDTHS[width]} flex-col gap-6 px-8 py-8`}
		>
			<span className="sr-only">{t("page")}</span>
			<Skeleton className="h-10 w-48" />
			{children}
		</section>
	);
}

/** A titled card (DESIGN.md's feature-card) holding `lines` lines of text. */
export function CardSkeleton({ lines = 3 }: { lines?: number }) {
	return (
		<div className="flex flex-col gap-4 rounded-md border border-hairline bg-canvas-elevated p-6">
			<Skeleton className="h-6 w-32" />
			{KEYS.slice(0, lines).map((key) => (
				<Skeleton key={key} className="h-4 w-full max-w-md" />
			))}
		</div>
	);
}

/** A list in a card, as the jobs and applications are: `rows` rows of a title and a detail. */
export function RowsSkeleton({ rows = 5 }: { rows?: number }) {
	return (
		<ul className="flex flex-col overflow-hidden rounded-md border border-hairline bg-canvas-elevated">
			{KEYS.slice(0, rows).map((key) => (
				<RowSkeleton key={key} />
			))}
		</ul>
	);
}

/** A row: its title and detail, then a short value at its end. */
function RowSkeleton() {
	return (
		<li className="flex items-center justify-between gap-4 border-b border-hairline px-6 py-4 last:border-b-0">
			<span className="flex flex-col gap-2">
				<Skeleton className="h-4 w-48" />
				<Skeleton className="h-3 w-64" />
			</span>
			<Skeleton className="h-4 w-20" />
		</li>
	);
}
