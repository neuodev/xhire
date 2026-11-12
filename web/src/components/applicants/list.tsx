"use client";

/**
 * A job's applicants, as a Linear list across the panel (common/list.tsx): the job's tabs, the name
 * search at their end once ⌘F asks for it (common/search.tsx), a group row saying how many applied
 * and in what order, the order a menu changing it (order.tsx), then one dense 36px line per
 * applicant, each opening their application.
 *
 *   (Overview) (Applicants 12)                       ⌘F →            [⌕ Galal     ]
 *   ─────────────────────────────────────────────────────────────────────────────────
 *   12 applicants   The newest first. ⌄
 *   ◉  Galal Ahmed    Nasr City, Cairo · 6 yrs                 20K–30K EGP/month   24 Oct
 *   ◉  Omar Khaled    Maadi, Cairo · 2 yrs                     12K EGP/month       21 Oct
 */

import { type JobId, route, searchable } from "@xhire/common";
import { type Applicant, type ApplicantSort, locationLabel } from "@xhire/db/schemas";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { type ReactNode, useState } from "react";

import { Avatar } from "@/components/applicants/avatar";
import { EmptyApplicants } from "@/components/applicants/empty";
import { OrderMenu } from "@/components/applicants/order";
import { displayName, type Person } from "@/components/applicants/person";
import { JobTabs } from "@/components/applicants/tabs";
import { useAmount, useShortSalary } from "@/components/applications/salary";
import { Empty } from "@/components/common/empty";
import {
	ListHeader,
	ListNone,
	ListRows,
	RowDate,
	RowText,
	rowVariants,
} from "@/components/common/list";
import { FindField } from "@/components/common/search";
import { Tooltip } from "@/components/common/tooltip";
import { CopyLinkButton } from "@/components/jobs/share";
import { toLocale } from "@/i18n/config";

/** An applicant as the list shows them: their application, and who they are (null if unknown). */
export type ApplicantRow = Applicant & { person: Person | null };

/** The job the applicants applied to, as its tabs need it. */
type Job = {
	id: JobId;
	/** Whether it has an assessment, which gets a tab of its own. */
	assessment: boolean;
	/** Whether it has a technical question, which gets a tab of its own. */
	question: boolean;
};

/**
 * The size of an applicant's photo in their line, in px: Linear's assignee avatar in an issue row
 * (DESIGN.md §7).
 */
const AVATAR_SIZE = 18;

/**
 * A job's applicants under its tabs, or the page saying there are none yet. The sort is in the URL
 * and done by the database; the name search is done here, since names live in Clerk.
 */
export function ApplicantList({
	job,
	rows,
	sort,
	link,
}: {
	/** The job they applied to. */
	job: Job;
	/** Its applicants, in the sort's order. */
	rows: ApplicantRow[];
	/** The order the database listed them in. */
	sort: ApplicantSort;
	/** The job's public link while it is open; null once closed. */
	link: string | null;
}) {
	const t = useTranslations("applicants");
	const amount = useAmount();
	const [query, setQuery] = useState("");

	if (rows.length === 0)
		return (
			<>
				<Tabs job={job} count={rows.length} />
				<NoApplicants link={link} />
			</>
		);
	return (
		<>
			<Tabs job={job} count={rows.length}>
				<FindField
					label={t("search.label")}
					placeholder={t("search.placeholder")}
					value={query}
					onValue={setQuery}
				/>
			</Tabs>
			<section className="flex flex-col">
				<ListHeader
					count={t("count", { count: rows.length, shown: amount(rows.length) })}
					detail={<OrderMenu jobId={job.id} sort={sort} />}
				/>
				<Rows
					jobId={job.id}
					rows={rows.filter((row) => matches(row.person, query))}
					query={query}
				/>
			</section>
		</>
	);
}

/** The job's tabs, the applicants' marked with their `count`, and `children` at their end. */
function Tabs({ job, count, children }: { job: Job; count: number; children?: ReactNode }) {
	return (
		<JobTabs
			jobId={job.id}
			count={count}
			current="applicants"
			assessment={job.assessment}
			question={job.question}
		>
			{children}
		</JobTabs>
	);
}

/**
 * Whether the name matches what was typed, ignoring case and Arabic letter forms: "جلال احمد"
 * matches "جلال أحمد". Nothing typed matches everyone; a person without a name, no one.
 */
function matches(person: Person | null, query: string): boolean {
	const text = searchable(query);
	if (text === "") return true;
	if (person === null || person.name === null) return false;
	return searchable(person.name).includes(text);
}

/** The applicants the search leaves; a line saying none match it. */
function Rows({ jobId, rows, query }: { jobId: JobId; rows: ApplicantRow[]; query: string }) {
	const t = useTranslations("applicants");
	if (rows.length === 0) return <ListNone text={t("noMatch", { query })} />;
	return (
		<ListRows>
			{rows.map((row) => (
				<ApplicantItem key={row.id} jobId={jobId} row={row} />
			))}
		</ListRows>
	);
}

/**
 * An applicant's line, opening their application: their photo, their name, where they live and
 * their years of experience in grey, a mark when they went dormant, the salary they ask for (from
 * sm up), and the day they applied.
 *   ◉  Galal Ahmed   Nasr City, Cairo · 6 yrs   [Inactive]   20K–30K EGP/month   24 Oct
 */
function ApplicantItem({ jobId, row }: { jobId: JobId; row: ApplicantRow }) {
	return (
		<li>
			<Link
				href={route("rApplicant", { id: jobId, applicationId: row.id })}
				data-track="open-applicant"
				className={rowVariants()}
			>
				<Avatar person={row.person} size={AVATAR_SIZE} />
				<RowText name={<Name person={row.person} />}>
					<Details row={row} />
				</RowText>
				<Dormant dormantAt={row.dormantAt} />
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
 *   Nasr City, Cairo, 6 years → "Nasr City, Cairo · 6 yrs";  no years → "Nasr City, Cairo"
 */
function Details({ row }: { row: ApplicantRow }) {
	const locale = toLocale(useLocale());
	const years = useYears(row.experienceYears);
	return [locationLabel(row.location, locale), years].filter((part) => part !== null).join(" · ");
}

/** Years of experience as the line says them: 6 → "6 yrs"; null when they never gave them. */
function useYears(years: number | null): string | null {
	const t = useTranslations("applicants");
	const amount = useAmount();
	if (years === null) return null;
	return t("years", { count: years, years: amount(years) });
}

/** That the assessment's reminders went unanswered, as a badge saying why on hover; else none. */
function Dormant({ dormantAt }: { dormantAt: number | null }) {
	const t = useTranslations("applicants.dormant");
	if (dormantAt === null) return null;
	return (
		<Tooltip content={t("why")}>
			<span className="shrink-0 rounded-sm border border-hairline px-1.5 text-body-sm text-mute">
				{t("label")}
			</span>
		</Tooltip>
	);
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
