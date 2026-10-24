import { useTranslations } from "next-intl";
import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import { Skeleton } from "@/components/common/skeleton";
import { Navbar, NavbarSkeleton } from "@/components/navbar";

/**
 * A settings page, recruiter's, candidate's or admin's, as Linear lays out its preferences: a
 * narrow column (672 px) in the middle of the page, its title, then its sections, each a small
 * heading over a hairline card of rows, a setting per row, its control at the row's end. The page
 * guards its own access.
 *
 *   Settings
 *   Interface
 *   ┌──────────────────────────────────────────────────────────┐
 *   │ Language                                [العربية|English] │
 *   │ The language the platform speaks to you in.               │
 *   ├──────────────────────────────────────────────────────────┤
 *   │ Theme                             [System|Light|Dark]     │
 *   └──────────────────────────────────────────────────────────┘
 */
export async function Settings({ children }: { children: ReactNode }) {
	const t = await getTranslations("settings");
	return (
		<>
			<Navbar crumbs={[{ label: t("title") }]} />
			<Column>
				<h1 className="text-heading-md text-ink">{t("title")}</h1>
				{children}
			</Column>
		</>
	);
}

/** The page's narrow column, centred, with room above it as Linear leaves. */
function Column({ children }: { children: ReactNode }) {
	return (
		<section className="mx-auto flex w-full max-w-2xl flex-col gap-8 px-8 pt-14 pb-12">
			{children}
		</section>
	);
}

/** A group of settings: its small heading, then its rows in one hairline card. */
export function SettingsSection({ title, children }: { title: string; children: ReactNode }) {
	return (
		<section className="flex flex-col gap-3">
			<h2 className="text-label-sm text-ink">{title}</h2>
			<ul className="flex flex-col divide-y divide-hairline rounded-md border border-hairline bg-hairline-soft">
				{children}
			</ul>
		</section>
	);
}

/** One setting's row: its name, and what it does in grey under it; its control at the end. */
export function SettingRow({
	label,
	hint,
	children,
}: {
	label: string;
	hint: string;
	children: ReactNode;
}) {
	return (
		<li className="flex items-center justify-between gap-6 px-4 py-3.5">
			<div className="flex min-w-0 flex-col gap-0.5">
				<h3 className="text-body-md text-ink">{label}</h3>
				<p className="text-body-sm text-mute">{hint}</p>
			</div>
			{children}
		</li>
	);
}

/** Keys for the placeholder rows, which have no ids of their own. */
const ROWS = ["one", "two"];

/** A settings page in its shape while it loads: the navbar, the title, and a section of rows. */
export function SettingsSkeleton() {
	const t = useTranslations("settings");
	return (
		<>
			<NavbarSkeleton crumbs={[{ label: t("title") }]} />
			<Column>
				<span className="sr-only" role="status">
					{t("loading")}
				</span>
				<Skeleton className="h-7 w-28" />
				<div className="flex flex-col gap-3">
					<Skeleton className="h-5 w-20" />
					<ul className="flex flex-col divide-y divide-hairline rounded-md border border-hairline bg-hairline-soft">
						{ROWS.map((row) => (
							<RowSkeleton key={row} />
						))}
					</ul>
				</div>
			</Column>
		</>
	);
}

/** One setting's row while it loads: its name and hint, and its control. */
function RowSkeleton() {
	return (
		<li className="flex items-center justify-between gap-6 px-4 py-3.5">
			<span className="flex flex-col gap-1.5">
				<Skeleton className="h-4 w-24" />
				<Skeleton className="h-3 w-56" />
			</span>
			<Skeleton className="h-7 w-40" />
		</li>
	);
}
