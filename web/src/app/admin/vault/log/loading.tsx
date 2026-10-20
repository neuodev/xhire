import { useTranslations } from "next-intl";

import { Skeleton } from "@/components/common/skeleton";
import { NavbarSkeleton } from "@/components/navbar";

/** Keys for the placeholder rows, which have no ids of their own. */
const ROWS = ["one", "two", "three", "four", "five", "six", "seven", "eight"];

/** The access log while it loads: its title and filters, then its rows in their shape. */
export default function Loading() {
	const t = useTranslations("admin.vault");
	return (
		<>
			<NavbarSkeleton crumbs={[{ label: t("title") }, { label: t("log.title") }]} />
			<section role="status" className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-8 py-8">
				<span className="sr-only">{t("log.loading")}</span>
				<div className="flex flex-wrap items-center justify-between gap-4">
					<Skeleton className="h-10 w-48" />
					<div className="flex gap-2">
						<Skeleton className="h-9 w-48" />
						<Skeleton className="h-9 w-48" />
					</div>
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
		<li className="grid grid-cols-5 gap-4 border-b border-hairline px-4 py-3 last:border-b-0">
			<Skeleton className="h-4 w-32" />
			<Skeleton className="h-4 w-28" />
			<Skeleton className="h-4 w-24" />
			<Skeleton className="h-4 w-28" />
			<Skeleton className="h-4 w-40" />
		</li>
	);
}
