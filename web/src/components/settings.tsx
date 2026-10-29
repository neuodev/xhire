import { useTranslations } from "next-intl";
import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import { Skeleton } from "@/components/common/skeleton";
import { Navbar, NavbarSkeleton } from "@/components/navbar";

/**
 * A settings page, recruiter's, candidate's or admin's, as Linear lays out its preferences
 * (DESIGN.md §6, §7): a 640px column in the middle of the page, 64px from its top; its title;
 * then its sections, each a heading over a card of rows, a setting per row, its select at the
 * row's end. The page guards its own access.
 *
 *   Settings
 *   Interface
 *   ╭──────────────────────────────────────────────────────────╮
 *   │ Language                                    [العربية  ⌄] │
 *   │ The language the platform speaks to you in.               │
 *   │ ┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄ │
 *   │ Theme                                       [▭ System ⌄] │
 *   ╰──────────────────────────────────────────────────────────╯
 */
export async function Settings({ children }: { children: ReactNode }) {
	const t = await getTranslations("settings");
	return (
		<>
			<Navbar crumbs={[{ label: t("title") }]} />
			<Column>
				<h1 className="text-title text-ink">{t("title")}</h1>
				{children}
			</Column>
		</>
	);
}

/** The page's column: 640px (max-w-160), centred, 64px (pt-16) under the navbar, as Linear's. */
function Column({ children }: { children: ReactNode }) {
	return (
		<section className="mx-auto flex w-full max-w-160 flex-col gap-8 px-8 pt-16 pb-12">
			{children}
		</section>
	);
}

/**
 * A settings card, as Linear's (DESIGN.md §7, Settings card): 10px corners, a step off the page
 * (bg-card) and edged by a 0.5px ring (shadow-card), its rows apart by 0.5px lines of the ring's
 * colour. Shared with its skeleton.
 */
const CARD = "flex flex-col divide-y-[0.5px] divide-card-ring rounded-[10px] bg-card shadow-card";

/** A group of settings: its heading, then its rows in one card. */
export function SettingsSection({ title, children }: { title: string; children: ReactNode }) {
	return (
		<section className="flex flex-col gap-3">
			<h2 className="text-section text-ink">{title}</h2>
			<ul className={CARD}>{children}</ul>
		</section>
	);
}

/**
 * A setting's row, as Linear's: at least 60px tall, inset 16px; its name (13px, 500) and what it
 * does in grey under it (12px), its control at the end. Shared with its skeleton.
 */
const ROW = "flex min-h-15 items-center justify-between gap-6 px-4 py-3";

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
		<li className={ROW}>
			<div className="flex min-w-0 flex-col gap-1">
				<h3 className="text-ui-label text-ink">{label}</h3>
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
				<Skeleton className="h-8 w-28" />
				<div className="flex flex-col gap-3">
					<Skeleton className="h-5 w-20" />
					<ul className={CARD}>
						{ROWS.map((row) => (
							<RowSkeleton key={row} />
						))}
					</ul>
				</div>
			</Column>
		</>
	);
}

/** One setting's row while it loads: its name and hint, and its select (30px, 8px corners). */
function RowSkeleton() {
	return (
		<li className={ROW}>
			<span className="flex flex-col gap-1.5">
				<Skeleton className="h-3.5 w-24" />
				<Skeleton className="h-3 w-56" />
			</span>
			<Skeleton className="h-7.5 w-24 shrink-0 rounded-[8px]" />
		</li>
	);
}
