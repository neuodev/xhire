import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { Skeleton } from "@/components/common/skeleton";
import { NavbarSkeleton } from "@/components/navbar";

/** Keys for the placeholder lines, which have no ids of their own. */
const LINES = ["one", "two", "three", "four"];

/** The billing page while it loads: its title, the credit, the usage and the history in their shape. */
export default function Loading() {
	const t = useTranslations("billing");
	return (
		<>
			<NavbarSkeleton crumbs={[{ label: t("title") }]} />
			<section role="status" className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-8 py-8">
				<span className="sr-only">{t("loading")}</span>
				<Skeleton className="h-10 w-40" />
				<Card>
					<Skeleton className="h-10 w-48" />
					<Skeleton className="h-4 w-64" />
				</Card>
				<Card>
					<Lines />
				</Card>
				<Card>
					<Lines />
				</Card>
			</section>
		</>
	);
}

/** A section's card, with its title's place. */
function Card({ children }: { children: ReactNode }) {
	return (
		<div className="flex flex-col gap-4 rounded-md border border-hairline bg-canvas-elevated p-6">
			<Skeleton className="h-6 w-32" />
			{children}
		</div>
	);
}

/** A list's lines: a label at the start, an amount at the end. */
function Lines() {
	return (
		<ul className="flex flex-col">
			{LINES.map((line) => (
				<LineSkeleton key={line} />
			))}
		</ul>
	);
}

function LineSkeleton() {
	return (
		<li className="flex items-center justify-between gap-4 border-b border-hairline py-3 last:border-b-0">
			<Skeleton className="h-4 w-48" />
			<Skeleton className="h-4 w-20" />
		</li>
	);
}
