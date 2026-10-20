import { useTranslations } from "next-intl";

import { Skeleton } from "@/components/common/skeleton";
import { NavbarSkeleton } from "@/components/navbar";

/** Keys for the placeholder rows, which have no ids of their own. */
const ROWS = ["one", "two", "three", "four", "five", "six"];

/** The companies page while it loads: its title, the search and the rows in their shape. */
export default function Loading() {
	const t = useTranslations("admin.companies");
	return (
		<>
			<NavbarSkeleton crumbs={[{ label: t("title") }]} />
			<section role="status" className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-8 py-8">
				<span className="sr-only">{t("loading")}</span>
				<div className="flex flex-wrap items-center justify-between gap-4">
					<Skeleton className="h-10 w-40" />
					<Skeleton className="h-9 w-full sm:w-80" />
				</div>
				<ul className="overflow-hidden rounded-md border border-hairline bg-canvas-elevated">
					{ROWS.map((row) => (
						<RowSkeleton key={row} />
					))}
				</ul>
			</section>
		</>
	);
}

function RowSkeleton() {
	return (
		<li className="flex items-center justify-between gap-4 border-b border-hairline px-6 py-4 last:border-b-0">
			<span className="flex flex-col gap-2">
				<Skeleton className="h-4 w-40" />
				<Skeleton className="h-3 w-56" />
			</span>
			<Skeleton className="h-4 w-20" />
		</li>
	);
}
