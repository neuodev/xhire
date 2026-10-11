import { useTranslations } from "next-intl";

import { Skeleton } from "@/components/common/skeleton";

// Keys for the placeholder rows, which have no ids of their own.
const ROWS = ["one", "two", "three", "four", "five", "six"];

// The applicants list while it loads: its toolbar and rows in their shape.
export default function Loading() {
	const t = useTranslations("applicants");
	return (
		<section role="status" className="mx-auto flex w-full max-w-5xl flex-col gap-4 px-8 py-8">
			<span className="sr-only">{t("loading")}</span>
			<div className="flex flex-wrap items-center justify-between gap-3">
				<Skeleton className="h-9 w-48" />
				<Skeleton className="h-9 w-full sm:w-64" />
			</div>
			<ul className="overflow-hidden rounded-md border border-hairline bg-canvas-elevated">
				{ROWS.map((row) => (
					<RowSkeleton key={row} />
				))}
			</ul>
		</section>
	);
}

function RowSkeleton() {
	return (
		<li className="flex items-center gap-3 border-b border-hairline px-6 py-3 last:border-b-0">
			<Skeleton className="size-8 rounded-full!" />
			<Skeleton className="h-4 w-40" />
			<Skeleton className="ms-auto hidden h-4 w-1/2 md:block" />
		</li>
	);
}
