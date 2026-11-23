import { cva, type VariantProps } from "class-variance-authority";
import type { ReactNode } from "react";

import { FieldError } from "@/components/common/field";
import { Skeleton, varied } from "@/components/common/skeleton";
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
 *
 * A page of several tabs (the recruiter's Account and Company) shows them under its title (`tabs`).
 */
export function Settings({
	title,
	hint,
	actions,
	tabs,
	children,
}: {
	/** The page's title, in the navbar's crumb and over its column. */
	title: string;
	/** What the page is for, in grey under its title, for a page that needs saying; none by default. */
	hint?: string;
	/** What the page does, at the navbar's end, as Linear puts a page's actions (the test call's Start). */
	actions?: ReactNode;
	/** The page's tabs, under its title and hint; none by default. */
	tabs?: ReactNode;
	/** The page's sections. */
	children: ReactNode;
}) {
	return (
		<>
			<Navbar crumbs={[{ label: title }]}>{actions}</Navbar>
			<Column>
				<Head title={title} hint={hint} tabs={tabs} />
				{children}
			</Column>
		</>
	);
}

/** The page's title with its hint 8px under it, and its tabs 16px under those when it has any. */
function Head({
	title,
	hint,
	tabs,
}: {
	/** The page's title. */
	title: string;
	/** What the page is for; none by default. */
	hint?: string;
	/** The page's tabs; none for a page without. */
	tabs: ReactNode;
}) {
	return (
		<div className="flex flex-col gap-4">
			<header className="flex flex-col gap-2">
				<h1 className="text-title text-ink">{title}</h1>
				<PageHint hint={hint} />
			</header>
			{tabs}
		</div>
	);
}

/** What the page is for, in grey under its title; nothing for a page whose title says it. */
function PageHint({
	hint,
}: {
	/** What the page is for; none for a page whose title says it. */
	hint: string | undefined;
}) {
	if (hint === undefined) return null;
	return <p className="text-body-md text-mute">{hint}</p>;
}

/**
 * The width of the settings' column, and of onboarding's, whose rows are the same: 640px (max-w-160),
 * centred, its content inset 32px, so 576px wide.
 */
export const COLUMN_WIDTH = "mx-auto w-full max-w-160 px-8";

/** The page's column, 64px (pt-16) under the navbar, as Linear's. */
function Column({
	children,
}: {
	/** The page's head and sections. */
	children: ReactNode;
}) {
	return (
		<section className={`flex flex-col gap-8 pt-16 pb-12 ${COLUMN_WIDTH}`}>{children}</section>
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

/** A card of rows with no heading over it, for a page whose own title says what it holds. */
export function SettingsRows({
	children,
}: {
	/** The card's rows (SettingRow). */
	children: ReactNode;
}) {
	return <ul className={CARD}>{children}</ul>;
}

/** A section's heading, over its card. */
function SectionTitle({
	title,
}: {
	/** The section's name. */
	title: string;
}) {
	return <h2 className="text-section text-ink">{title}</h2>;
}

/**
 * A group of settings: its heading, an action at its end when it has one (Invite), then its rows
 * in one card.
 */
export function SettingsSection({
	title,
	action,
	children,
}: {
	/** The section's heading. */
	title: string;
	/** What it does, at the heading's end (Invite); none by default. */
	action?: ReactNode;
	/** The card's rows (SettingRow). */
	children: ReactNode;
}) {
	return (
		<section className="flex flex-col gap-3">
			<div className="flex items-center justify-between gap-3">
				<SectionTitle title={title} />
				{action}
			</div>
			<ul className={CARD}>{children}</ul>
		</section>
	);
}

/**
 * A section whose card holds something other than rows (billing's table of spending): its
 * heading, then the card as SettingsSection draws it, what it holds drawing its own lines.
 */
export function SettingsCard({
	title,
	children,
}: {
	/** The section's heading. */
	title: string;
	/** What the card holds, drawing its own lines. */
	children: ReactNode;
}) {
	return (
		<section className="flex flex-col gap-3">
			<SectionTitle title={title} />
			<div className={`overflow-hidden ${SURFACE}`}>{children}</div>
		</section>
	);
}

/** A card's only row when it has nothing to list, in grey: "No transactions yet." */
export function SettingEmpty({
	children,
}: {
	/** What the row says. */
	children: string;
}) {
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
	/** The setting's name, or a member's with "You" after it. */
	label: ReactNode;
	/** What it does, or a pending invitation's "Invited" with its expiry on hover. */
	hint?: ReactNode;
	/** The setting's control, at the row's end. */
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
function RowLabel({
	id,
	children,
}: {
	/** The control's id it labels; none for a row that names no control. */
	id: string | undefined;
	/** The name. */
	children: ReactNode;
}) {
	if (id === undefined) return <h3 className="text-ui-label text-ink">{children}</h3>;
	return (
		<label htmlFor={id} className="text-ui-label text-ink">
			{children}
		</label>
	);
}

/**
 * How wide a field is at its row's end, from sm up; the row's width below sm:
 *   text → 180px (w-45), as Linear's account profile: a name, a phone, a place;
 *   link → 256px (w-64), so a username still shows after github.com/ or linkedin.com/in/;
 *   list → 384px (w-96), so three or four skills fit a line, beside their short name in the 544px row.
 */
const fieldWidth = cva("flex w-full flex-col gap-1", {
	variants: { width: { text: "sm:w-45", link: "sm:w-64", list: "sm:w-96" } },
	defaultVariants: { width: "text" },
});

/**
 * A field's row, as the candidate's profile and the company's details edit theirs: its name and
 * hint at the start, the field and its error under it at the end.
 */
export function SettingField({
	id,
	label,
	hint,
	width,
	error,
	children,
}: {
	/** The field's id, which its name labels. */
	id: string;
	/** The field's name. */
	label: string;
	/** What it is for, in grey under its name; none by default. */
	hint?: string;
	/** How wide the field is (fieldWidth); text by default. */
	width?: VariantProps<typeof fieldWidth>["width"];
	/** Its error's message, under it; none while it is fine. */
	error: string | undefined;
	/** The field. */
	children: ReactNode;
}) {
	return (
		<SettingRow id={id} label={label} hint={hint}>
			<div className={fieldWidth({ width })}>
				{children}
				<FieldError message={error} />
			</div>
		</SettingRow>
	);
}

/** What the setting does, in grey under its name; nothing for a setting that needs no more. */
function RowHint({
	hint,
}: {
	/** What the setting does; undefined for none. */
	hint: ReactNode;
}) {
	if (hint === undefined) return null;
	return <p className="text-body-sm text-mute">{hint}</p>;
}

/**
 * A section of a settings page while it loads: its key, its rows' keys, and their shape: a
 * setting's row (its name and hint, its control at the end); a table's (billing's usage: a header
 * row, then four columns, the last two numbers at the end); or a file's (a profile's CVs: its
 * icon, name and details, the button removing it), then the zone dropping another.
 */
export type SectionSkeleton = {
	/** The section's key. */
	id: string;
	/** Its rows' keys, one per placeholder row: ["one", "two"]. */
	rows: readonly string[];
	/** How its rows look; a setting's by default. */
	shape?: SectionShape;
};

/** How a section's rows look while they load. */
type SectionShape = "settings" | "table" | "files";

/**
 * The settings' own shape while they load: Interface's two rows (language, theme), then Sessions'
 * one and Connected apps' one.
 */
export const SETTINGS_SECTIONS: readonly SectionSkeleton[] = [
	{ id: "interface", rows: ["one", "two"] },
	{ id: "sessions", rows: ["one"] },
	{ id: "apps", rows: ["one"] },
];

/**
 * A settings page in its shape while it loads: the navbar, title and tabs as they will show, and
 * its sections of rows (`sections`, the settings' own by default); `label` says it loads, to
 * screen readers only.
 */
export function SettingsSkeleton({
	title,
	tabs,
	label,
	sections = SETTINGS_SECTIONS,
}: {
	/** The page's title, as it will show. */
	title: string;
	/** The page's tabs, as they will show; none for a page without. */
	tabs?: ReactNode;
	/** That the page loads, for screen readers. */
	label: string;
	/** The sections on their way; the settings' own by default. */
	sections?: readonly SectionSkeleton[];
}) {
	return (
		<>
			<NavbarSkeleton crumbs={[{ label: title }]} />
			<Column>
				<span className="sr-only" role="status">
					{label}
				</span>
				<Head title={title} tabs={tabs} />
				{sections.map((section) => (
					<SectionRows key={section.id} rows={section.rows} shape={section.shape} />
				))}
			</Column>
		</>
	);
}

/**
 * One settings section while it loads, for a page laying out its own (a company's, which shows
 * its billing's usage and history as billing does).
 */
export function SettingsSectionSkeleton({
	section,
}: {
	/** The section on its way. */
	section: SectionSkeleton;
}) {
	return <SectionRows rows={section.rows} shape={section.shape} />;
}

/** One section while it loads: its heading, then its rows in a card, in their shape. */
function SectionRows({
	rows,
	shape = "settings",
}: {
	/** Its rows' keys. */
	rows: readonly string[];
	/** How its rows look; a setting's by default. */
	shape?: SectionShape;
}) {
	/** The row skeleton of the section's shape. */
	const Row = SECTION_ROWS[shape];
	return (
		<div className="flex flex-col gap-3">
			<Skeleton className="h-5 w-20" />
			<ul className={CARD}>
				<TableHeadSkeleton show={shape === "table"} />
				{rows.map((row, index) => (
					<Row key={row} index={index} />
				))}
				<DropSkeleton show={shape === "files"} />
			</ul>
		</div>
	);
}

/**
 * A table's row while it loads, as billing's usage lays it out (billing/usage.tsx): 36px high, its
 * cells 12px apart and 16px in from the card's edges: the job, its stage, then the candidates and
 * what they cost at the end, the text's widths as the row's place makes them (varied).
 */
function TableRowSkeleton({
	index,
}: {
	/** The row's place in the section, from 0, which varies its widths. */
	index: number;
}) {
	return (
		<li className="flex h-9 items-center gap-3 px-4">
			<Skeleton className="h-3.5" width={varied(index, { min: 7, max: 12, unit: "rem" })} />
			<span className="me-auto">
				<Skeleton className="h-3" width={varied(index + 3, { min: 4, max: 7, unit: "rem" })} />
			</span>
			<Skeleton className="h-3 w-8" />
			<Skeleton className="h-3" width={varied(index + 1, { min: 3, max: 5, unit: "rem" })} />
		</li>
	);
}

/** A table's header row while it loads, its column names smaller; none for a settings section. */
function TableHeadSkeleton({
	show,
}: {
	/** Whether the section is a table. */
	show: boolean;
}) {
	if (!show) return null;
	return (
		<li className="flex h-9 items-center gap-3 px-4">
			<Skeleton className="h-2.5 w-12" />
			<Skeleton className="me-auto h-2.5 w-12" />
			<Skeleton className="h-2.5 w-16" />
			<Skeleton className="h-2.5 w-12" />
		</li>
	);
}

/**
 * One setting's row while it loads: its name and hint, as wide as the row's place makes them
 * (varied), and its control (30px, 8px corners).
 */
function RowSkeleton({
	index,
}: {
	/** The row's place in the section, from 0, which varies its widths. */
	index: number;
}) {
	return (
		<li className={ROW}>
			<span className="flex flex-col gap-1.5">
				<Skeleton className="h-3.5" width={varied(index, { min: 4, max: 8, unit: "rem" })} />
				<Skeleton className="h-3" width={varied(index + 2, { min: 9, max: 17, unit: "rem" })} />
			</span>
			<Skeleton className="h-7.5 w-24 shrink-0 rounded-[8px]" />
		</li>
	);
}

/**
 * A file's row while it loads, as a profile's CV is (candidates/editor.tsx): as tall as a setting's
 * row (60px), its icon, its name over its size and date, and the button removing it.
 */
function FileRowSkeleton({
	index,
}: {
	/** The row's place in the section, from 0, which varies its name's width. */
	index: number;
}) {
	return (
		<li className="flex min-h-15 items-center gap-3 px-4 py-3">
			<Skeleton className="size-4 shrink-0" />
			<span className="flex flex-1 flex-col gap-1.5">
				<Skeleton className="h-3.5" width={varied(index, { min: 10, max: 14, unit: "rem" })} />
				<Skeleton className="h-3 w-32" />
			</span>
			<Skeleton className="size-7 shrink-0 rounded-full" />
		</li>
	);
}

/**
 * The zone dropping another file, after a files section's rows, as CvDrop draws it in its 12px
 * inset: its upload icon over its two lines; none for the other shapes.
 */
function DropSkeleton({
	show,
}: {
	/** Whether the section is of files. */
	show: boolean;
}) {
	if (!show) return null;
	return (
		<li className="p-3">
			<div className="flex flex-col items-center gap-2 rounded-md border border-dashed border-hairline px-6 py-8">
				<Skeleton className="size-5" />
				<Skeleton className="h-3.5 w-48" />
				<Skeleton className="h-3 w-32" />
			</div>
		</li>
	);
}

/** Each shape's row while it loads, at its place in the section. */
const SECTION_ROWS: Record<SectionShape, (props: { index: number }) => ReactNode> = {
	settings: RowSkeleton,
	table: TableRowSkeleton,
	files: FileRowSkeleton,
};
