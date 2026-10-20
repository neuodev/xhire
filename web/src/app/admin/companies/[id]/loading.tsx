import { useTranslations } from "next-intl";

import { Skeleton } from "@/components/common/skeleton";
import { NavbarSkeleton } from "@/components/navbar";

/** Keys for the placeholder figures and lines, which have no ids of their own. */
const FIGURES = ["available", "balance", "held"];
const LINES = ["one", "two", "three"];

/**
 * A company's page while it loads: the navbar (the companies, then the company's name, not known
 * yet), its name, its credit and grant form, and its members.
 */
export default function Loading() {
	const t = useTranslations("admin");
	return (
		<>
			<NavbarSkeleton crumbs={[{ label: t("companies.title") }, null]} />
			<section role="status" className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-8 py-8">
				<span className="sr-only">{t("company.loading")}</span>
				<Skeleton className="h-10 w-56" />
				<div className="flex flex-col gap-4 rounded-md border border-hairline bg-canvas-elevated p-6">
					<Skeleton className="h-6 w-24" />
					<div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
						{FIGURES.map((figure) => (
							<FigureSkeleton key={figure} />
						))}
					</div>
					<Skeleton className="h-9 w-full" />
					<Skeleton className="h-9 w-full" />
				</div>
				<div className="flex flex-col gap-4 rounded-md border border-hairline bg-canvas-elevated p-6">
					<Skeleton className="h-6 w-24" />
					{LINES.map((line) => (
						<Skeleton key={line} className="h-4 w-64" />
					))}
				</div>
			</section>
		</>
	);
}

function FigureSkeleton() {
	return (
		<span className="flex flex-col gap-2">
			<Skeleton className="h-3 w-20" />
			<Skeleton className="h-6 w-28" />
		</span>
	);
}
