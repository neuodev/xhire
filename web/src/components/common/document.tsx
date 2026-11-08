import { cva, type VariantProps } from "class-variance-authority";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { Editor } from "@/components/common/editor";
import { textDirection } from "@/components/common/input";
import { Markdown } from "@/components/common/markdown";
import { Skeleton, varied } from "@/components/common/skeleton";
import { PUBLICATION, StatusIcon } from "@/components/common/status";

/**
 * A record laid out as Linear lays out an issue: a document, its title the page's heading and its
 * text under it, beside a column of its properties. Each part edits itself when given `onChange`
 * and reads otherwise, so a draft and what it publishes are one page:
 *
 *   <Document properties={<Properties label="Job properties">…</Properties>}>
 *     <DocumentTitle value="Backend engineer" />
 *     <DocumentBody value={description} onChange={save} label="Description" … />
 *   </Document>
 */

/** A part's value, read-only, or editable with what editing it needs. */
type Part<Editable = unknown> = { value: string } & (Reading | (Editing & Editable));

/** Read-only: nothing changes it. */
type Reading = { onChange?: undefined };

/** Editable: how a change saves, and what it needs while edited. */
type Editing = {
	onChange(value: string): void;
	/** What it holds, for screen readers. */
	label: string;
	/** A sample of what goes in it, shown while it is empty. */
	placeholder: string;
	invalid: boolean;
	/** What shows under it: its error, or the agent's change under the recruiter's edit. */
	notes: ReactNode;
};

/**
 * The page: `header` over the document (a draft's steps, its actions), the document's parts in a
 * centred column, and its properties beside them. Without properties their column stays empty, so
 * a draft's step without any (an empty one) keeps its column where the others have it. It fills
 * the page under its navbar (flex-1 in the shell's column), so a short one doesn't scroll.
 */
export function Document({
	header,
	properties,
	children,
}: {
	header?: ReactNode;
	properties?: ReactNode;
	children: ReactNode;
}) {
	return (
		<div className="grid flex-1 grid-cols-[minmax(0,1fr)] lg:grid-cols-[minmax(0,1fr)_22rem]">
			<article className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-8 py-8">
				<Header>{header}</Header>
				{children}
			</article>
			{properties}
		</div>
	);
}

/** The row over the document, its parts at either end; none without any. */
function Header({ children }: { children: ReactNode }) {
	if (children === undefined) return null;
	return (
		<header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
			{children}
		</header>
	);
}

/** The title's style, written or read. */
const TITLE = "text-heading-lg text-ink";

/** The title, as the page's heading: written in place while editable, read otherwise. */
export function DocumentTitle(props: Part<{ id?: string; maxLength?: number }>) {
	if (props.onChange === undefined)
		return (
			<h1 dir="auto" className={TITLE}>
				{props.value}
			</h1>
		);
	const { id, value, onChange, maxLength, label, placeholder, invalid, notes } = props;
	return (
		<div className="flex flex-col gap-1.5">
			<input
				id={id}
				value={value}
				onChange={(event) => onChange(event.target.value)}
				maxLength={maxLength}
				placeholder={placeholder}
				aria-label={label}
				aria-invalid={invalid}
				dir={textDirection(value)}
				className={`w-full bg-transparent outline-none placeholder:text-faint ${TITLE}`}
			/>
			{notes}
		</div>
	);
}

/**
 * The text under the title, in Markdown: the editor while editable, the text as it reads otherwise.
 * `images` keeps the images in it while it is edited. The editor fills the document's column
 * down to the page's foot (Document fills the page under its navbar), its notes under
 * it, so clicking anywhere under the text writes in it.
 */
export function DocumentBody(props: Part<{ images?: boolean }>) {
	if (props.onChange === undefined) return <Markdown look="document" value={props.value} />;
	const { value, onChange, label, placeholder, invalid, notes, images } = props;
	return (
		<div className="flex flex-1 flex-col gap-1.5">
			<Editor
				look="document"
				value={value}
				onChange={onChange}
				label={label}
				placeholder={placeholder}
				invalid={invalid}
				images={images}
			/>
			{notes}
		</div>
	);
}

/**
 * The column beside the document, as Linear lays out a project's: its cards of properties
 * (PropertyCard) 8px apart, with no line between it and the document; under the document on a
 * narrow screen. Its inset at the top, against what is beside it:
 *   document  16px, all round
 *   list      4px, level with a list's first row (ListRows)
 */
const column = cva("flex flex-col gap-2 px-4 pb-4", {
	variants: { beside: { document: "pt-4", list: "pt-1" } },
	defaultVariants: { beside: "document" },
});

/** The document's properties, in their column. */
export function Properties({
	label,
	beside,
	children,
}: { label: string; children: ReactNode } & VariantProps<typeof column>) {
	return (
		<aside aria-label={label} className={column({ beside })}>
			{children}
		</aside>
	);
}

/**
 * A card of properties, as Linear groups a project's (Properties, Milestones, Activity): 12px
 * corners, a step off the page's surface (bg-card) and edged by a 0.5px ring rather than a
 * border (shadow-card), its contents inset 12px, its rows close together (LAYOUTS). A
 * document's first card is headed "Properties" (`title`), as Linear's is; the others say what
 * they hold with their own first label (Skills, Budget). A card none of whose properties has a
 * value is left out (empty, its properties render nothing).
 *
 *   ┌ Properties ───────────────┐
 *   │ Seniority   ⫶ Senior       │
 *   │ Workplace   ⇄ Hybrid       │
 *   └────────────────────────────┘
 *
 * `end` sits at the heading's end: "Checks  6 of 8".
 */
export function PropertyCard({
	title,
	end,
	children,
}: {
	title?: string;
	end?: ReactNode;
	children: ReactNode;
}) {
	return (
		<section className="flex flex-col gap-1 rounded-md bg-card px-3 py-2 shadow-card empty:hidden">
			<CardTitle title={title} end={end} />
			{children}
		</section>
	);
}

/** A card's heading, as tall as a row; nothing for a card without one. */
function CardTitle({ title, end }: { title: string | undefined; end: ReactNode }) {
	if (title === undefined) return null;
	return (
		<h2 className="flex h-8 items-center justify-between text-label-sm text-body">
			{title}
			{end}
		</h2>
	);
}

/**
 * Where a property's value sits: beside its label, or under it (a list of skills). A row is
 * Linear's: at least 32px tall, so with the card's 4px gap the rows sit 36px apart, its label
 * column 88px and 8px from the value, 96px in all; a taller control (a 36px input) makes its own
 * row taller. The row is shared with properties laid out by hand (the post editor's).
 */
export const PROPERTY_ROW = "grid min-h-8 grid-cols-[5.5rem_minmax(0,1fr)] items-center gap-2";

/** Where a property's value sits in each layout (PROPERTY_ROW). */
const LAYOUTS = {
	row: PROPERTY_ROW,
	stack: "flex flex-col gap-2",
} as const;

/**
 * A property: its label, muted, its value in its layout, then its notes. A property with no value
 * (null) is left out.
 */
export function Property({
	label,
	id,
	layout = "row",
	notes,
	children,
}: {
	label: string;
	/** The id of the control holding its value, which the label names. */
	id?: string;
	layout?: keyof typeof LAYOUTS;
	/** What shows under it: its error, or the agent's change under the recruiter's edit. */
	notes?: ReactNode;
	children: ReactNode;
}) {
	if (children === null) return null;
	return (
		<div className="flex flex-col gap-1">
			<div className={LAYOUTS[layout]}>
				<Label id={id}>{label}</Label>
				<Value>{children}</Value>
			</div>
			{notes}
		</div>
	);
}

/**
 * A status as a property's value, as Linear shows an issue's: its icon (common/status.tsx: a
 * dashed grey ring, a half-filled amber one while scheduled, an indigo check once published), its
 * word, then what goes with it (a date). As tall as a property's select (28px), its icon where
 * the select's is.
 *   ┄ Draft  ◑ Scheduled Oct 30, 9:00 AM  ● Published
 */
export function StatusValue({
	status,
	children,
}: {
	status: keyof typeof PUBLICATION;
	children: ReactNode;
}) {
	return <MarkedValue mark={<StatusIcon status={PUBLICATION[status]} />}>{children}</MarkedValue>;
}

/**
 * A property's value led by its mark, as Linear shows an issue's status or project: the mark (a
 * status, a stage's icon), then its words. As tall as a property's select (28px), its mark where
 * the select's icon is.
 *   ◇ Assessment;  ● Evaluated
 */
export function MarkedValue({ mark, children }: { mark: ReactNode; children: ReactNode }) {
	return (
		<span className="flex h-7 min-w-0 items-center gap-2 whitespace-nowrap px-2 text-body-md text-ink">
			{mark}
			{children}
		</span>
	);
}

/** The label's style. */
const LABEL = "truncate text-body-sm text-mute";

/** A property's label, naming its control when it has one. */
function Label({ id, children }: { id: string | undefined; children: string }) {
	if (id === undefined) return <span className={LABEL}>{children}</span>;
	return (
		<label htmlFor={id} className={LABEL}>
			{children}
		</label>
	);
}

/**
 * A value read as text, padded to line up with a select's; a control as it is. It starts where the
 * page does, its own text isolated, so a number on an Arabic page lines up with the words above it.
 */
function Value({ children }: { children: ReactNode }) {
	if (typeof children !== "string") return children;
	return (
		<span className="truncate px-2 text-body-md text-ink">
			<bdi>{children}</bdi>
		</span>
	);
}

/** Keys for the text's placeholder lines. */
const LINES = ["one", "two", "three"];

/**
 * What a property's value looks like while it loads: a bar beside its label (a choice, a date);
 * a pill beside it, for a value that is a button (a CV opening its PDF); chips under it (skills,
 * tags, authors); lines of text under it (a focus, a description); or a picture under it (a
 * post's preview image, 40:21 as it is shared).
 */
type ValueShape = "bar" | "button" | "chips" | "text" | "image";

/**
 * A property while it loads: its label alone, its value a bar beside it, or its label and its
 * value's shape.
 *   "Seniority"                           → Seniority  ▭▭▭
 *   { label: "Skills", value: "chips" }   → Skills, then ▭ ▭ ▭
 *   { label: "Focus", value: "text" }     → Focus, then two lines
 */
export type LoadingProperty = string | { label: string; value: ValueShape };

/** A loading property's label. */
function labelOf(property: LoadingProperty): string {
	if (typeof property === "string") return property;
	return property.label;
}

/** A loading property's value's shape: a bar for one given by its label alone. */
function shapeOf(property: LoadingProperty): ValueShape {
	if (typeof property === "string") return "bar";
	return property.value;
}

/** Where each shape of value sits: a bar beside its label, the rest under it (Property's layout). */
const SHAPE_LAYOUTS: Record<ValueShape, keyof typeof LAYOUTS> = {
	bar: "row",
	button: "row",
	chips: "stack",
	text: "stack",
	image: "stack",
};

/**
 * A document while it loads: `header`, its title and lines of its text, then any `sections` the
 * page has under its text (an assessment's rubric, a question's solution), its properties beside
 * them: the "Properties" card's (`properties`), then each card after it (`cards`), as the page
 * lays them out. Screen readers hear that it is loading.
 */
export function DocumentSkeleton({
	header,
	properties,
	cards,
	sections,
}: {
	header?: ReactNode;
	properties: readonly LoadingProperty[];
	cards?: readonly (readonly LoadingProperty[])[];
	sections?: ReactNode;
}) {
	const t = useTranslations("loading");
	return (
		<Document header={header} properties={<PropertiesSkeleton labels={properties} cards={cards} />}>
			<span role="status" className="sr-only">
				{t("page")}
			</span>
			<Skeleton className="h-8 w-2/3" />
			<div className="flex flex-col gap-3">
				{LINES.map((line) => (
					<Skeleton key={line} className="h-4 w-full" />
				))}
			</div>
			{sections}
		</Document>
	);
}

/**
 * The properties' cards while they load, as the page lays them out: "Properties" with its
 * properties, each beside or over the shape of its value, then each card after it (`cards`,
 * untitled as the page's are); for DocumentSkeleton, and a page drawing its own document's
 * skeleton (an applicant's).
 */
export function PropertiesSkeleton({
	labels,
	cards = [],
}: {
	labels: readonly LoadingProperty[];
	cards?: readonly (readonly LoadingProperty[])[];
}) {
	const t = useTranslations("document");
	return (
		<div aria-hidden className={column()}>
			<PropertyCard title={t("properties")}>
				{labels.map((property, index) => (
					<PropertySkeleton key={labelOf(property)} property={property} index={index} />
				))}
			</PropertyCard>
			{cards.map((card, index) => (
				<CardSkeleton
					key={card.map(labelOf).join()}
					card={card}
					start={labels.length + index * CARD_PLACES}
				/>
			))}
		</div>
	);
}

/**
 * How many places each card after "Properties" takes in the run of widths, more than any holds,
 * so no two cards' values share a place: card 2 of a rail whose first card has 7 properties
 * starts at 7 + 1 × 8 = 15.
 */
const CARD_PLACES = 8;

/**
 * One untitled card of properties while it loads (a job's skills, an applicant's contacts), its
 * values' widths counted on from `start`, so its bars do not repeat the cards' above.
 */
function CardSkeleton({ card, start }: { card: readonly LoadingProperty[]; start: number }) {
	return (
		<PropertyCard>
			{card.map((property, index) => (
				<PropertySkeleton key={labelOf(property)} property={property} index={start + index} />
			))}
		</PropertyCard>
	);
}

/**
 * A property while it loads: its label, and its value's shape where that shape sits, as wide as
 * its place among the properties gives (`index`, see varied).
 */
function PropertySkeleton({ property, index }: { property: LoadingProperty; index: number }) {
	const shape = shapeOf(property);
	const Value = VALUES[shape];
	return (
		<Property label={labelOf(property)} layout={SHAPE_LAYOUTS[shape]}>
			<Value index={index} />
		</Property>
	);
}

/**
 * A value beside its label while it loads: a bar a short value's width, each its own, as "Remote"
 * and "Oct 20, 2026" are: 64px to 144px.
 */
function BarSkeleton({ index }: { index: number }) {
	return <Skeleton className="h-4" width={varied(index, { min: 4, max: 9, unit: "rem" })} />;
}

/**
 * A value that is a button while it loads, beside its label: a pill as tall as an app button
 * (28px), a file's name's width (CvValue).
 */
function ButtonSkeleton({ index }: { index: number }) {
	return (
		<Skeleton
			className="h-7 rounded-pill"
			width={varied(index, { min: 9, max: 12, unit: "rem" })}
		/>
	);
}

/** Keys for the chips a value shows while it loads, as many as a short list of skills. */
const CHIPS = ["one", "two", "three"];

/**
 * Chips under their label while they load, as tall as a skill's label (24px), as SkillList draws
 * them, each as wide as a skill's name might be: 48px to 96px.
 */
function ChipsSkeleton({ index }: { index: number }) {
	return (
		<div className="flex flex-wrap gap-2">
			{CHIPS.map((chip, place) => (
				<Skeleton
					key={chip}
					className="h-6"
					width={varied(index + place, { min: 3, max: 6, unit: "rem" })}
				/>
			))}
		</div>
	);
}

/** Text under its label while it loads: two lines, the second shorter. */
function TextSkeleton() {
	return (
		<div className="flex flex-col gap-2 py-1.5">
			<Skeleton className="h-4 w-full" />
			<Skeleton className="h-4 w-2/3" />
		</div>
	);
}

/** A picture under its label while it loads, as wide as its card, 40:21 as a shared link's. */
function ImageSkeleton() {
	return <Skeleton className="aspect-[40/21] w-full rounded-md" />;
}

/** The skeleton of each shape of value, at its place among the properties. */
const VALUES: Record<ValueShape, (props: { index: number }) => ReactNode> = {
	bar: BarSkeleton,
	button: ButtonSkeleton,
	chips: ChipsSkeleton,
	text: TextSkeleton,
	image: ImageSkeleton,
};
