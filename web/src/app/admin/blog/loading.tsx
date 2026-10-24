import { useTranslations } from "next-intl";

import { Skeleton } from "@/components/common/skeleton";
import { NavbarSkeleton } from "@/components/navbar";

/** Keys for the placeholder rows, which have no ids of their own. */
const ROWS = ["one", "two", "three", "four"];

/**
 * The blog's posts while they load: the navbar with its key and button, the title and rows in
 * their shape.
 */
export default function Loading() {
	const t = useTranslations("admin.blog");
	return (
		<>
			<NavbarSkeleton crumbs={[{ label: t("title") }]}>
				<Skeleton className="size-8 rounded-pill" />
				<Skeleton className="h-8 w-28 rounded-pill" />
			</NavbarSkeleton>
			<section role="status" className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-8 py-8">
				<span className="sr-only">{t("loading")}</span>
				<h1 className="text-heading-lg text-ink">{t("title")}</h1>
				<ul className="overflow-hidden rounded-md border border-hairline bg-canvas-elevated">
					{ROWS.map((row) => (
						<RowSkeleton key={row} />
					))}
				</ul>
			</section>
		</>
	);
}

/** One post's row while it loads: its title and address, and its status. */
function RowSkeleton() {
	return (
		<li className="flex items-center justify-between gap-4 border-b border-hairline px-6 py-4 last:border-b-0">
			<span className="flex flex-col gap-2">
				<Skeleton className="h-4 w-56" />
				<Skeleton className="h-3 w-40" />
			</span>
			<Skeleton className="h-6 w-20 rounded-full" />
		</li>
	);
}
