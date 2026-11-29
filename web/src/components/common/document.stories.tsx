import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button } from "@/components/common/button";
import {
	Document,
	DocumentBody,
	DocumentSkeleton,
	DocumentTitle,
	MarkedValue,
	Properties,
	PropertiesSkeleton,
	Property,
	PropertyCard,
	StatusValue,
} from "@/components/common/document";
import { Skeleton } from "@/components/common/skeleton";
import { StageIcon } from "@/components/common/stage";

/**
 * A record laid out as Linear lays out an issue: a document read, and edited in place, valid or
 * not; with a header over it, and without properties beside it; its properties' cards, each
 * layout and kind of value (text, a status, a marked value, one left out for having none, a
 * card's end, a card left out for holding nothing); its column beside a list; long content; and
 * the page while it loads, with every shape of value. Languages and themes come from the toolbar.
 */
const meta = {
	title: "Common/Document",
	parameters: { nextjs: { appDirectory: true } },
	decorators: [
		(Story) => (
			<div className="flex min-h-dvh flex-col bg-panel">
				<Story />
			</div>
		),
	],
} satisfies Meta;

export default meta;

/** A story of the document. */
type Story = StoryObj<typeof meta>;

/** The job's title. */
const TITLE = "Senior Backend Engineer";

/** The job's description, in Markdown: a paragraph, a heading, a list and code. */
const DESCRIPTION = [
	"We are looking for a backend engineer to own our payments service.",
	"",
	"## What you will do",
	"",
	"- Design and ship APIs used by 2,000 merchants",
	"- Keep settlement under 30 seconds",
	"- Review your teammates' code",
	"",
	"```ts",
	"export function settle(amount: number): number {",
	"\treturn Math.round(amount * 100) / 100;",
	"}",
	"```",
].join("\n");

/** How many parts the long description has: enough to scroll the page. */
const LONG_PARTS = 12;

/** A description long enough to scroll the page. */
const LONG_DESCRIPTION = Array.from(
	{ length: LONG_PARTS },
	(_, index) =>
		`## Part ${index + 1}\n\nOur payments service settles 40,000 transactions a day across three banks, and every one of them has to reconcile by the end of the next working day, whatever the banks' own systems are doing.`,
).join("\n\n");

/** A title too long for one line. */
const LONG_TITLE =
	"Senior Backend Engineer, Payments and Settlement Platform, Cairo or Remote within Egypt";

/**
 * The job's properties, as its page's rail shows them: "Properties" with text, a status and a
 * property with no value (left out), a card with an end, and a card of a stacked value.
 */
function JobProperties({ beside }: { beside?: "document" | "list" }) {
	const t = useTranslations();
	return (
		<Properties label={t("job.form.properties")} beside={beside}>
			<PropertyCard title={t("document.properties")}>
				<Property label={t("job.form.seniority")}>{t("job.form.seniorities.senior")}</Property>
				<Property label={t("job.form.workplace")}>{t("job.form.workplaces.hybrid")}</Property>
				<Property label={t("job.form.budget")}>20,000–30,000 EGP</Property>
				<Property label={t("job.form.status")}>
					<StatusValue status="published">Oct 20, 2026</StatusValue>
				</Property>
				<Property label={t("job.form.employmentType")}>{null}</Property>
			</PropertyCard>
			<PropertyCard
				title={t("applicants.fields.stage")}
				end={<span className="text-body-sm text-mute tabular-nums">6 of 8</span>}
			>
				<Property label={t("applicants.fields.stage")}>
					<MarkedValue mark={<StageIcon stage="assessment" />}>
						{t("billing.stages.assessment")}
					</MarkedValue>
				</Property>
			</PropertyCard>
			<PropertyCard>
				<Property label={t("job.form.skills")} layout="stack">
					<span className="px-2 text-body-md text-ink">Go, PostgreSQL, Redis, Kubernetes</span>
				</Property>
			</PropertyCard>
		</Properties>
	);
}

/** A document read: its title, then its text, beside its properties. */
export const Reading: Story = {
	render: () => (
		<Document properties={<JobProperties />}>
			<DocumentTitle value={TITLE} />
			<DocumentBody value={DESCRIPTION} />
		</Document>
	),
};

/**
 * A draft's document, its title and text edited in place; `invalid` empties its title and shows
 * the error under it.
 */
function Editing({ invalid }: { invalid: boolean }) {
	const t = useTranslations("job.form");
	const [title, setTitle] = useState(invalid ? "" : TITLE);
	const [body, setBody] = useState(DESCRIPTION);
	return (
		<Document properties={<JobProperties />}>
			<DocumentTitle
				value={title}
				onChange={setTitle}
				label={t("role")}
				placeholder={t("rolePlaceholder")}
				invalid={invalid}
				notes={<Required show={invalid} />}
			/>
			<DocumentBody
				value={body}
				onChange={setBody}
				label={t("description")}
				placeholder={t("descriptionPlaceholder")}
				invalid={false}
				notes={null}
			/>
		</Document>
	);
}

/** The error under an empty title; nothing while it is valid. */
function Required({ show }: { show: boolean }) {
	const t = useTranslations("job.form");
	if (!show) return null;
	return <p className="text-body-sm text-error">{t("required")}</p>;
}

/** A draft edited in place: the title an input, the text the editor. */
export const Editable: Story = { render: () => <Editing invalid={false} /> };

/** A draft whose title is empty: its placeholder, and the error under it. */
export const EditableInvalid: Story = { render: () => <Editing invalid /> };

/** The row over the document: a draft's step at its start, its action at its end. */
function Header() {
	const t = useTranslations("job.form");
	return (
		<>
			<span className="text-body-sm text-mute">{t("properties")}</span>
			<Button track="story-publish">{t("publish")}</Button>
		</>
	);
}

/** With a header over the document. */
export const WithHeader: Story = {
	render: () => (
		<Document header={<Header />} properties={<JobProperties />}>
			<DocumentTitle value={TITLE} />
			<DocumentBody value={DESCRIPTION} />
		</Document>
	),
};

/** Without properties: their column stays empty, the document where it would be beside them. */
export const WithoutProperties: Story = {
	render: () => (
		<Document>
			<DocumentTitle value={TITLE} />
			<DocumentBody value={DESCRIPTION} />
		</Document>
	),
};

/** A long title and a text long enough to scroll. */
export const LongContent: Story = {
	render: () => (
		<Document properties={<JobProperties />}>
			<DocumentTitle value={LONG_TITLE} />
			<DocumentBody value={LONG_DESCRIPTION} />
		</Document>
	),
};

/** The properties' column beside a list, inset to its first row's level. */
export const BesideList: Story = {
	render: () => (
		<div className="grid flex-1 grid-cols-[minmax(0,1fr)_22rem]">
			<ul className="flex flex-col gap-1 p-4 pt-1">
				<li className="flex h-11 items-center px-4 text-body-md text-ink">Galal Ahmed</li>
				<li className="flex h-11 items-center px-4 text-body-md text-ink">Omar Khaled</li>
			</ul>
			<JobProperties beside="list" />
		</div>
	),
};

/** Every publication status a property shows: a draft, scheduled, published. */
export const Statuses: Story = {
	render: () => (
		<div className="w-88">
			<Properties label="Post">
				<PropertyCard>
					<Property label="Draft">
						<StatusValue status="draft">Draft</StatusValue>
					</Property>
					<Property label="Scheduled">
						<StatusValue status="scheduled">Oct 30, 9:00 AM</StatusValue>
					</Property>
					<Property label="Published">
						<StatusValue status="published">Oct 20, 2026</StatusValue>
					</Property>
				</PropertyCard>
			</Properties>
		</div>
	),
};

/** A card none of whose properties has a value: left out, the next card first. */
function EmptyCardRail() {
	const t = useTranslations();
	return (
		<div className="w-88">
			<Properties label={t("applicants.fields.label")}>
				<PropertyCard>
					<Property label={t("applicants.fields.phone")}>{null}</Property>
				</PropertyCard>
				<PropertyCard title={t("document.properties")}>
					<Property label={t("job.form.seniority")}>{t("job.form.seniorities.senior")}</Property>
				</PropertyCard>
			</Properties>
		</div>
	);
}

/** A card none of whose properties has a value: left out, the next card first. */
export const EmptyCard: Story = { render: () => <EmptyCardRail /> };

/**
 * The page while it loads: a bar, a button, chips, text and a picture for values, two cards
 * after "Properties", a header and a section under the text.
 */
export const Loading: Story = {
	render: () => (
		<DocumentSkeleton
			header={<Skeleton className="h-7 w-40 rounded-pill" />}
			properties={[
				"Seniority",
				"Workplace",
				{ label: "CV", value: "button" },
				{ label: "Skills", value: "chips" },
				{ label: "Focus", value: "text" },
				{ label: "Preview", value: "image" },
			]}
			cards={[["Email", "Phone"], [{ label: "Tags", value: "chips" }]]}
			sections={<Skeleton className="h-40 w-full rounded-md" />}
		/>
	),
};

/** The page while it loads, with only the "Properties" card's bars. */
export const LoadingPlain: Story = {
	render: () => <DocumentSkeleton properties={["Seniority", "Workplace", "Budget"]} />,
};

/** The properties' cards alone while they load, as a page drawing its own document's skeleton. */
export const PropertiesLoading: Story = {
	render: () => (
		<div className="w-88">
			<PropertiesSkeleton
				labels={["Stage", "State"]}
				cards={[["Location", "Experience", "Salary"], [{ label: "Skills", value: "chips" }]]}
			/>
		</div>
	),
};
