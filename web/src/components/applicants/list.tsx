"use client";

/**
 * A job's applicants, as a Linear list across the panel (common/list.tsx): the job's tabs, the name
 * search at their end once ⌘F asks for it (common/search.tsx) beside their order (order.tsx), then
 * a group per stage that holds anyone, the latest first, with one dense 36px line per applicant,
 * each opening their application.
 *
 *   (Overview) (Assessment) (Technical question) (Applicants 12)   [⌕ Ahmed     ]  Newest ⌄
 *   ──────────────────────────────────────────────────────────────────────────────────────
 *   ◕ Assessment  1
 *   ●  ◉  Ahmed Ali     Nasr City, Cairo, 6 yrs    Evaluated   20K–30K EGP/month   14 Oct
 *   ◑ Screening interview  1
 *   ○  ◉  Omar Khaled   Maadi, Cairo, 2 yrs        Invited     12K EGP/month       26 Oct
 */

import { Collapsible } from "@base-ui/react/collapsible";
import { type JobId, route, STAGES, type Stage, searchable } from "@xhire/common";
import {
	type ApplicantSort,
	type ApplicantState,
	type ListedApplicant,
	locationLabel,
	sortApplicants,
} from "@xhire/db/schemas";
import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { type ComponentProps, type ReactNode, useState } from "react";

import { Avatar } from "@/components/applicants/avatar";
import { EmptyApplicants } from "@/components/applicants/empty";
import { OrderMenu, useOrder } from "@/components/applicants/order";
import { displayName, type Person } from "@/components/applicants/person";
import { JobTabs } from "@/components/applicants/tabs";
import { useAmount, useShortSalary } from "@/components/applications/salary";
import { Empty } from "@/components/common/empty";
import {
	ListGroupSkeleton,
	ListHeader,
	ListNone,
	ListRows,
	RowDate,
	RowText,
	rowVariants,
} from "@/components/common/list";
import { FindField } from "@/components/common/search";
import { ProgressIcon, type Status, StatusIcon } from "@/components/common/status";
import { Tooltip } from "@/components/common/tooltip";
import { CopyLinkButton } from "@/components/jobs/share";
import { toLocale } from "@/i18n/config";

/** An applicant as the list shows them: their application, and who they are (null if unknown). */
export type ApplicantRow = ListedApplicant & { person: Person | null };

/**
 * The size of an applicant's photo in their line, in px: Linear's assignee avatar in an issue row
 * (DESIGN.md §7).
 */
const AVATAR_SIZE = 18;

/** The stages as the list runs them, the latest first. */
const LATEST_FIRST = [...STAGES].reverse();

/** How much of its ring each stage's mark fills. */
const STAGE_PARTS: Record<Stage, ComponentProps<typeof ProgressIcon>["part"]> = {
	analysis: "quarter",
	screening: "half",
	assessment: "most",
	technical: "whole",
};

/** How each state is marked: waiting on the candidate, under way, done, or stopped. */
const STATE_STATUS: Record<ApplicantState, Status> = {
	reading: "in-progress",
	analyzed: "done",
	flagged: "stopped",
	inviting: "in-progress",
	uninvited: "stopped",
	invited: "todo",
	started: "in-progress",
	completed: "done",
	expired: "stopped",
	assigned: "todo",
	opened: "in-progress",
	submitted: "in-review",
	evaluated: "done",
	dormant: "stopped",
};

/**
 * A job's applicants under its tabs, or the page saying there are none yet. Their order and the
 * name search are done here, as the list holds them all and names live in Clerk.
 */
export function ApplicantList({
	jobId,
	rows,
	sort,
	link,
}: {
	/** The job they applied to. */
	jobId: JobId;
	/** Its applicants, in any order. */
	rows: ApplicantRow[];
	/** The order they open in, from the address (?sort=). */
	sort: ApplicantSort;
	/** The job's public link while it is open; null once closed. */
	link: string | null;
}) {
	const t = useTranslations("applicants");
	const [query, setQuery] = useState("");
	const order = useOrder(jobId, sort);

	if (rows.length === 0)
		return (
			<>
				<JobTabs jobId={jobId} count={rows.length} current="applicants" />
				<NoApplicants link={link} />
			</>
		);
	return (
		<>
			<JobTabs jobId={jobId} count={rows.length} current="applicants">
				<FindField
					label={t("search.label")}
					placeholder={t("search.placeholder")}
					value={query}
					onValue={setQuery}
				/>
				<OrderMenu sort={order.sort} onOrder={order.order} />
			</JobTabs>
			<Stages
				jobId={jobId}
				rows={sortApplicants(rows, order.sort).filter((row) => matches(row.person, query))}
				query={query}
			/>
		</>
	);
}

/**
 * Whether the name matches what was typed, ignoring case and Arabic letter forms (searchable).
 * Nothing typed matches everyone; a person without a name, no one.
 */
function matches(person: Person | null, query: string): boolean {
	const text = searchable(query);
	if (text === "") return true;
	if (person === null || person.name === null) return false;
	return searchable(person.name).includes(text);
}

/**
 * The applicants the search leaves, by stage; a line saying none match it. Which stages are folded
 * is kept here, so a stage the search empties opens as it was once it shows again.
 */
function Stages({ jobId, rows, query }: { jobId: JobId; rows: ApplicantRow[]; query: string }) {
	const t = useTranslations("applicants");
	const [folded, setFolded] = useState<ReadonlySet<Stage>>(new Set());

	/** Folds the stage, or opens it. */
	function fold(stage: Stage, open: boolean) {
		const next = new Set(folded);
		if (open) next.delete(stage);
		else next.add(stage);
		setFolded(next);
	}

	if (rows.length === 0) return <ListNone text={t("noMatch", { query })} />;
	return LATEST_FIRST.map((stage) => (
		<StageGroup
			key={stage}
			jobId={jobId}
			stage={stage}
			rows={rows.filter((row) => row.progress.stage === stage)}
			open={!folded.has(stage)}
			onOpen={(open) => fold(stage, open)}
		/>
	));
}

/** Placeholder stages, each with keys for its rows, which have no ids of their own. */
const SKELETON_GROUPS = [
	{ id: "later", rows: ["one", "two"] },
	{ id: "earlier", rows: ["one", "two", "three"] },
];

/** An applicant's line as its skeleton draws it, part for part (ApplicantItem). */
const SKELETON_ROW = ["status", "avatar", "name", "place", "state", "salary", "date"] as const;

/**
 * The stages while they load, as the list draws them: a group row over its applicants' lines.
 * Screen readers hear that they are loading.
 */
export function StagesSkeleton() {
	const t = useTranslations("applicants");
	return (
		<div role="status">
			<span className="sr-only">{t("loading")}</span>
			{SKELETON_GROUPS.map((group) => (
				<ListGroupSkeleton key={group.id} row={SKELETON_ROW} rows={group.rows} />
			))}
		</div>
	);
}

/** A stage that folds, with its applicants; nothing while no one is at it. */
function StageGroup({
	jobId,
	stage,
	rows,
	open,
	onOpen,
}: {
	jobId: JobId;
	stage: Stage;
	rows: ApplicantRow[];
	open: boolean;
	onOpen(open: boolean): void;
}) {
	const t = useTranslations("billing.stages");
	const amount = useAmount();
	if (rows.length === 0) return null;
	return (
		<Collapsible.Root open={open} onOpenChange={onOpen} render={<section />}>
			<Collapsible.Trigger
				nativeButton={false}
				data-track="fold-applicant-stage"
				className="group cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-link"
				render={
					<ListHeader
						icon={<ProgressIcon part={STAGE_PARTS[stage]} />}
						label={t(stage)}
						detail={<StageCount count={amount(rows.length)} />}
					/>
				}
			/>
			<Collapsible.Panel>
				<ListRows>
					{rows.map((row) => (
						<ApplicantItem key={row.id} jobId={jobId} row={row} />
					))}
				</ListRows>
			</Collapsible.Panel>
		</Collapsible.Root>
	);
}

/** How many a stage holds, and its caret, turned once folded. */
function StageCount({ count }: { count: string }) {
	return (
		<span className="flex items-center gap-1.5 tabular-nums">
			{count}
			<ChevronDown
				aria-hidden
				className="size-3 transition duration-150 group-not-data-panel-open:-rotate-90 rtl:group-not-data-panel-open:rotate-90"
			/>
		</span>
	);
}

/** An applicant's line, opening their application. */
function ApplicantItem({ jobId, row }: { jobId: JobId; row: ApplicantRow }) {
	return (
		<li>
			<Link
				href={route("rApplicant", { id: jobId, applicationId: row.id })}
				data-track="open-applicant"
				className={rowVariants()}
			>
				<StateMark state={row.progress.state} />
				<Avatar person={row.person} size={AVATAR_SIZE} />
				<RowText name={<Name person={row.person} />}>
					<Details row={row} />
				</RowText>
				<StateWord state={row.progress.state} />
				<Salary row={row} />
				<RowDate at={row.createdAt} />
			</Link>
		</li>
	);
}

/**
 * The applicant's name (their email until they give one), taking at most 45% of the line; "No
 * name", in grey, for a deleted account.
 */
function Name({ person }: { person: Person | null }) {
	const t = useTranslations("applicants");
	if (person === null)
		return (
			<span className="max-w-[45%] shrink-0 truncate text-body-md text-mute">{t("unnamed")}</span>
		);
	return (
		<span className="max-w-[45%] shrink-0 truncate text-body-md text-ink">
			<bdi>{displayName(person, t("unnamed"))}</bdi>
		</span>
	);
}

/**
 * Where the applicant lives, then their years of experience when they gave them:
 *   Nasr City, Cairo, 6 years → "Nasr City, Cairo, 6 yrs";  no years → "Nasr City, Cairo"
 */
function Details({ row }: { row: ApplicantRow }) {
	const t = useTranslations("applicants");
	const place = locationLabel(row.location, toLocale(useLocale()));
	const years = useYears(row.experienceYears);
	if (years === null) return place;
	return t("details", { place, years });
}

/** Years of experience as the line says them: 6 → "6 yrs"; null when they never gave them. */
function useYears(years: number | null): string | null {
	const t = useTranslations("applicants");
	const amount = useAmount();
	if (years === null) return null;
	return t("years", { count: years, years: amount(years) });
}

/**
 * Where the applicant stands, as a mark. One who stopped says why: on hover, and to screen readers
 * as part of their line, which keyboard focus reaches.
 */
function StateMark({ state }: { state: ApplicantState }) {
	const t = useTranslations("applicants.why");
	const status = STATE_STATUS[state];
	if (status !== "stopped") return <StatusIcon status={status} />;
	return (
		<Tooltip content={t(state)}>
			<span className="flex shrink-0">
				<StatusIcon status={status} label={t(state)} />
			</span>
		</Tooltip>
	);
}

/** Where the applicant stands, in a column of its own so the words line up. */
function StateWord({ state }: { state: ApplicantState }) {
	const t = useTranslations("applicants.states");
	return <span className="w-24 shrink-0 truncate text-body-sm text-body">{t(state)}</span>;
}

/** The salary asked for, short, in its currency, a month: "20K–30K EGP/month"; from sm up only. */
function Salary({ row }: { row: ApplicantRow }) {
	const t = useTranslations("applicants");
	const salary = useShortSalary(row);
	return (
		<span className="hidden shrink-0 text-body-sm text-mute tabular-nums sm:inline">
			{t("salary", { amount: salary })}
		</span>
	);
}

/**
 * No one applied yet, as Linear introduces an empty page (common/empty.tsx): a picture of
 * applicants, that there are none, and for an open job the button copying its public link to
 * share, the link itself not shown; a closed job says it closed empty, with nothing to do.
 */
function NoApplicants({ link }: { link: string | null }) {
	const t = useTranslations("applicants.empty");
	return (
		<Empty
			picture={<EmptyApplicants closed={link === null} />}
			title={t("title")}
			intro={t(link === null ? "closed" : "body")}
			action={shareAction(link)}
		/>
	);
}

/** The empty page's action: copying an open job's link; none for a closed job's. */
function shareAction(link: string | null): ReactNode {
	if (link === null) return null;
	return <CopyLinkButton link={link} />;
}
