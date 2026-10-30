import { useTranslations } from "next-intl";

import { Skeleton, varied } from "@/components/common/skeleton";
import { NavbarSkeleton } from "@/components/navbar";
import { type SectionSkeleton, SettingsSectionSkeleton } from "@/components/settings";

/** Keys for the placeholder figures, fields and members, which have no ids of their own. */
const FIGURES = ["available", "balance", "held"];
const FIELDS = ["amount", "note"];
const MEMBERS = ["one", "two", "three"];

/** The company's billing under its members, as billing's page shows it (r/billing/loading.tsx). */
const BILLING: readonly SectionSkeleton[] = [
	{ id: "usage", rows: ["one", "two", "total"], shape: "table" },
	{ id: "history", rows: ["one", "two", "three", "four"] },
];

/**
 * A company's page while it loads, in its shape (page.tsx): the navbar (the companies, then the
 * company's name, not known yet), its name, its credit with the form granting more (an amount, a
 * note, Grant), its members (each a name over an email, their role at the end), then its usage's
 * table and its history.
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
					{FIELDS.map((field) => (
						<FieldSkeleton key={field} />
					))}
					<Skeleton className="h-7 w-20 rounded-pill" />
				</div>
				<div className="flex flex-col rounded-md border border-hairline bg-canvas-elevated p-6">
					<Skeleton className="mb-4 h-6 w-24" />
					{MEMBERS.map((member, index) => (
						<MemberSkeleton key={member} index={index} />
					))}
				</div>
				{BILLING.map((section) => (
					<SettingsSectionSkeleton key={section.id} section={section} />
				))}
			</section>
		</>
	);
}

/** One of the credit's figures while it loads: its label over its amount. */
function FigureSkeleton() {
	return (
		<span className="flex flex-col gap-2">
			<Skeleton className="h-3 w-20" />
			<Skeleton className="h-6 w-28" />
		</span>
	);
}

/** One of the grant form's fields while it loads: its label over its 36px input. */
function FieldSkeleton() {
	return (
		<span className="flex flex-col gap-1.5">
			<Skeleton className="h-3.5 w-20" />
			<Skeleton className="h-9 w-full" />
		</span>
	);
}

/**
 * A member's row while it loads: their name over their email, as wide as the row's place makes
 * them (varied), their role at the end.
 */
function MemberSkeleton({ index }: { index: number }) {
	return (
		<div className="flex items-center justify-between gap-4 border-b border-hairline py-3 last:border-b-0">
			<span className="flex flex-col gap-1.5">
				<Skeleton className="h-3.5" width={varied(index, { min: 7, max: 11, unit: "rem" })} />
				<Skeleton className="h-3" width={varied(index + 2, { min: 10, max: 15, unit: "rem" })} />
			</span>
			<Skeleton className="h-3 w-14" />
		</div>
	);
}
