import type { ReactNode } from "react";

import { Skeleton } from "@/components/common/skeleton";
import { Navbar, NavbarSkeleton } from "@/components/navbar";

/**
 * A settings page, as Linear lays out its preferences and its account's profile (DESIGN.md §6,
 * §7): a 640px column in the middle of the page, 64px from its top; its title; then its
 * sections, each a heading over a card of rows, a setting per row, its control at the row's end.
 * The settings pages (recruiter's, candidate's, admin's) and the candidate's profile are drawn
 * so. The page guards its own access.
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
export function Settings({ title, children }: { title: string; children: ReactNode }) {
	return (
		<>
			<Navbar crumbs={[{ label: title }]} />
			<Column>
				<h1 className="text-title text-ink">{title}</h1>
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
const SURFACE = "rounded-[10px] bg-card shadow-card";

/** A card of rows (SURFACE), the rows apart by 0.5px lines. */
const CARD = `flex flex-col divide-y-[0.5px] divide-card-ring ${SURFACE}`;

/** A section's heading, over its card. */
function SectionTitle({ title }: { title: string }) {
	return <h2 className="text-section text-ink">{title}</h2>;
}

/** A group of settings: its heading, then its rows in one card. */
export function SettingsSection({ title, children }: { title: string; children: ReactNode }) {
	return (
		<section className="flex flex-col gap-3">
			<SectionTitle title={title} />
			<ul className={CARD}>{children}</ul>
		</section>
	);
}

/**
 * A section whose card holds something other than rows (billing's table of spending): its
 * heading, then the card as SettingsSection draws it, what it holds drawing its own lines.
 */
export function SettingsCard({ title, children }: { title: string; children: ReactNode }) {
	return (
		<section className="flex flex-col gap-3">
			<SectionTitle title={title} />
			<div className={`overflow-hidden ${SURFACE}`}>{children}</div>
		</section>
	);
}

/** A card's only row when it has nothing to list, in grey: "No transactions yet." */
export function SettingEmpty({ children }: { children: string }) {
	return (
		<li className="flex min-h-15 items-center px-4 py-3 text-body-md text-mute">{children}</li>
	);
}

/**
 * A setting's row, as Linear's: at least 60px tall, inset 16px; its name (13px, 500) and what it
 * does in grey under it (12px), its control at the end. On a narrow screen the control drops
 * under the name rather than squeezing it. Shared with its skeleton.
 */
const ROW = "flex min-h-15 flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3";

/**
 * One setting's row: its name, and what it does in grey under it when there is more to say; its
 * control at the end. With `id`, the name is the control's label.
 */
export function SettingRow({
	id,
	label,
	hint,
	children,
}: {
	/** The control's id, which the name labels. */
	id?: string;
	label: string;
	hint?: string;
	children: ReactNode;
}) {
	return (
		<li className={ROW}>
			<div className="flex min-w-0 flex-col gap-1">
				<RowLabel id={id}>{label}</RowLabel>
				<RowHint hint={hint} />
			</div>
			{children}
		</li>
	);
}

/** The row's name: the control's label when the row names one, its heading otherwise. */
function RowLabel({ id, children }: { id: string | undefined; children: string }) {
	if (id === undefined) return <h3 className="text-ui-label text-ink">{children}</h3>;
	return (
		<label htmlFor={id} className="text-ui-label text-ink">
			{children}
		</label>
	);
}

/** What the setting does, in grey under its name; nothing for a setting that needs no more. */
function RowHint({ hint }: { hint: string | undefined }) {
	if (hint === undefined) return null;
	return <p className="text-body-sm text-mute">{hint}</p>;
}

/** A section of a settings page while it loads: its key, and its rows' keys. */
export type SectionSkeleton = { id: string; rows: readonly string[] };

/** The settings' own shape while they load: one section of two rows (language, theme). */
const SETTINGS_SECTIONS: readonly SectionSkeleton[] = [{ id: "interface", rows: ["one", "two"] }];

/**
 * A settings page in its shape while it loads: the navbar and title as they will show, and its
 * sections of rows (`sections`, the settings' one by default); `label` says it loads, to screen
 * readers only.
 */
export function SettingsSkeleton({
	title,
	label,
	sections = SETTINGS_SECTIONS,
}: {
	title: string;
	label: string;
	sections?: readonly SectionSkeleton[];
}) {
	return (
		<>
			<NavbarSkeleton crumbs={[{ label: title }]} />
			<Column>
				<span className="sr-only" role="status">
					{label}
				</span>
				<h1 className="text-title text-ink">{title}</h1>
				{sections.map((section) => (
					<SectionRows key={section.id} rows={section.rows} />
				))}
			</Column>
		</>
	);
}

/** One section while it loads: its heading, then its rows in a card. */
function SectionRows({ rows }: { rows: readonly string[] }) {
	return (
		<div className="flex flex-col gap-3">
			<Skeleton className="h-5 w-20" />
			<ul className={CARD}>
				{rows.map((row) => (
					<RowSkeleton key={row} />
				))}
			</ul>
		</div>
	);
}

/** One setting's row while it loads: its name and hint, and its control (30px, 8px corners). */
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
