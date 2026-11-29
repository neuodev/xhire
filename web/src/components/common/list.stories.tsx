import { Collapsible } from "@base-ui/react/collapsible";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { Pencil, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";

import { useAmount } from "@/components/applications/salary";
import { Button } from "@/components/common/button";
import {
	ChipLink,
	GroupHeader,
	ListBar,
	ListGroupSkeleton,
	ListHeader,
	ListNone,
	ListPaging,
	ListRows,
	ListSkeleton,
	ListSummary,
	RowActions,
	RowDate,
	RowName,
	RowStatus,
	RowsSkeleton,
	RowText,
	rowVariants,
} from "@/components/common/list";
import { StageIcon } from "@/components/common/stage";

/**
 * A list view's parts, as Linear lays one out across its panel, with the admin's blog posts: the
 * bar of chips, the group row, the summary in the navbar; a group's header, plain, and folding
 * while stuck under a toolbar; rows, dimmed, with their status, a long title cut, actions on hover,
 * a day with and without its time; the list, a group and rows while they load, each kind of row
 * part; the line for an empty list; and the paging, on its first, a middle and its last page, and
 * none for one page. Languages and themes come from the toolbar.
 */
const meta = {
	title: "Common/List",
	parameters: { nextjs: { appDirectory: true } },
	decorators: [
		(Story) => (
			<div className="min-h-dvh bg-panel">
				<Story />
			</div>
		),
	],
} satisfies Meta;

export default meta;

/** A story of the list. */
type Story = StoryObj<typeof meta>;

/** When the rows' posts are from, in ms since the epoch: 26 Oct 2026, 11:37 UTC. */
const AT = 1_793_014_620_000;

/** How many posts the sample blog holds, each chip's share of them. */
const COUNT_BY_CHIP = { all: 12, draft: 3, scheduled: 1, published: 8 } as const;

/** The chips, in the bar's order. */
const CHIPS = ["all", "draft", "scheduled", "published"] as const;

/** The bar's chips, the drafts' the one shown, each with how many it holds. */
function Chips() {
	const t = useTranslations("admin.blog.filters");
	const amount = useAmount();
	return (
		<ListBar>
			{CHIPS.map((chip) => (
				<ChipLink
					key={chip}
					href={`/admin/blog?status=${chip}`}
					label={t(chip)}
					count={amount(COUNT_BY_CHIP[chip])}
					active={chip === "draft"}
					track="story-chip"
				/>
			))}
		</ListBar>
	);
}

/** The chips over a list, filtering it. */
export const Bar: Story = { render: () => <Chips /> };

/** How many companies the long header counts: 1,204. */
const COMPANIES = 1204;

/** The group row, its count and order; a long detail cut; then the summary a navbar shows. */
function Summaries() {
	const blog = useTranslations("admin.blog");
	const companies = useTranslations("admin.companies");
	const amount = useAmount();
	const count = blog("count", { count: COUNT_BY_CHIP.all, shown: amount(COUNT_BY_CHIP.all) });
	return (
		<div className="flex flex-col gap-6">
			<ListHeader count={count} detail={blog("order")} />
			<ListHeader count={companies("count", { count: COMPANIES })} detail={blog("intro")} />
			<div className="px-6">
				<ListSummary count={companies("count", { count: COMPANIES })} detail={blog("intro")} />
			</div>
		</div>
	);
}

/** The group row and the navbar's summary, short and cut. */
export const Headers: Story = { render: () => <Summaries /> };

/** How many the folding group holds: 1,240. */
const FOLDED_COUNT = 1240;

/** A stage's group header: plain, or with `fold` folding its rows, stuck under a toolbar. */
function StageGroup({ fold }: { fold: boolean }) {
	const t = useTranslations("billing.stages");
	const amount = useAmount();
	if (!fold)
		return <GroupHeader icon={<StageIcon stage="technical" />} title={t("technical")} count="2" />;
	return (
		<Collapsible.Root defaultOpen render={<section />}>
			<GroupHeader
				icon={<StageIcon stage="screening" />}
				title={t("screening")}
				count={amount(FOLDED_COUNT)}
				below="toolbar"
				fold={{ track: "story-fold" }}
			/>
			<Collapsible.Panel>
				<Rows />
			</Collapsible.Panel>
		</Collapsible.Root>
	);
}

/** A group's header, plain, stuck under the navbar. */
export const Group: Story = { render: () => <StageGroup fold={false} /> };

/** A group that folds, its header the button, stuck under a toolbar; click it to fold. */
export const FoldingGroup: Story = { render: () => <StageGroup fold /> };

/** Rows: published, scheduled with a long title cut and its time, a draft dimmed with actions. */
function Rows() {
	const t = useTranslations("admin.blog.status");
	const edit = useTranslations("blog");
	const remove = useTranslations("admin.playground.call.delete");
	return (
		<ListRows>
			<li className={rowVariants()}>
				<RowStatus status="published" label={t("published")} />
				<RowText name={<RowName>How we hire in a week</RowName>}>/blog/hiring</RowText>
				<RowDate at={AT} />
			</li>
			<li className={rowVariants()}>
				<RowStatus status="scheduled" label={t("scheduled")} />
				<RowText
					name={
						<RowName>
							Hiring senior engineers in Egypt without a single phone screen, from the first CV to
							the signed offer
						</RowName>
					}
				>
					/blog/hiring-senior-engineers-in-egypt-without-a-single-phone-screen
				</RowText>
				<RowDate at={AT} time />
			</li>
			<li className={rowVariants({ muted: true })}>
				<RowStatus status="draft" label={t("draft")} />
				<RowText name={<RowName>Remote work in Cairo</RowName>}>/blog/remote</RowText>
				<RowActions>
					<Button variant="ghost" size="icon-sm" aria-label={edit("edit")}>
						<Pencil className="size-3.5" aria-hidden />
					</Button>
					<Button variant="ghost" size="icon-sm" aria-label={remove("label")}>
						<Trash2 className="size-3.5" aria-hidden />
					</Button>
				</RowActions>
				<RowDate at={AT} />
			</li>
		</ListRows>
	);
}

/** Each kind of row, as its list draws it; hover the dimmed one for its actions. */
export const RowKinds: Story = { render: () => <Rows /> };

/** The keys of placeholder rows, as they have no ids of their own. */
const ROWS = ["one", "two", "three", "four"];

/** A list while it loads: chips with a select and paging, or with none of them (`bare`). */
function Loading({ bare }: { bare: boolean }) {
	const t = useTranslations("admin.blog");
	if (bare)
		return (
			<ListSkeleton
				header={false}
				row={["name", "details", "date"]}
				rows={ROWS}
				label={t("loading")}
			/>
		);
	return (
		<ListSkeleton chips={[...CHIPS]} filters={["status"]} rows={ROWS} paging label={t("loading")} />
	);
}

/** A whole list while it loads: its chips with a select, its group row, its rows and paging. */
export const ListLoading: Story = { render: () => <Loading bare={false} /> };

/** A list with no chips or group row while it loads, its rows of a name, a line and a date. */
export const BareListLoading: Story = { render: () => <Loading bare /> };

/** A group while it loads: its header's block over an applicant's rows. */
export const GroupLoading: Story = {
	render: () => (
		<ListGroupSkeleton
			row={["status", "avatar", "name", "place", "state", "salary", "date"]}
			rows={["one", "two", "three"]}
		/>
	),
};

/** Every part a row's skeleton can hold, across four rows. */
export const EveryRowPart: Story = {
	render: () => (
		<div className="flex flex-col">
			<RowsSkeleton row={["icon", "name", "details", "date"]} rows={["one"]} />
			<RowsSkeleton row={["status", "avatar", "name", "place", "state", "date"]} rows={["one"]} />
			<RowsSkeleton row={["number", "name", "difficulty", "skills", "time"]} rows={["one"]} />
			<RowsSkeleton row={["name", "details", "salary", "amount", "who"]} rows={["one"]} />
		</div>
	),
};

/** The line a list shows while it holds nothing. */
function NothingLine() {
	const t = useTranslations("admin.blog");
	return <ListNone text={t("none")} />;
}

/** A list holding nothing. */
export const Nothing: Story = { render: () => <NothingLine /> };

/** A list's page's address: 2 → "/admin/companies?page=2". */
const href = (page: number) => `/admin/companies?page=${page}`;

/** How many pages the short list has. */
const PAGES = 76;

/** How many pages the long list has, its middle one shown. */
const MANY_PAGES = 1200;

/** The paging on the first of 76 pages: the way back dimmed. */
export const FirstPage: Story = {
	render: () => <ListPaging page={1} pages={PAGES} href={href} track="story-page" />,
};

/** The paging on page 600 of 1,200. */
export const MiddlePage: Story = {
	render: () => (
		<ListPaging page={MANY_PAGES / 2} pages={MANY_PAGES} href={href} track="story-page" />
	),
};

/** The paging on the last page: the way on dimmed. */
export const LastPage: Story = {
	render: () => <ListPaging page={PAGES} pages={PAGES} href={href} track="story-page" />,
};

/** A list that fits on one page: no paging at all. */
export const OnePage: Story = {
	render: () => <ListPaging page={1} pages={1} href={href} track="story-page" />,
};
