"use client";

import { route, searchable } from "@xhire/common";
import {
	APPLICANT_SORTS,
	type Applicant,
	type ApplicantSort,
	locationLabel,
} from "@xhire/db/schemas";
import { cx } from "class-variance-authority";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useFormatter, useLocale, useNow, useTranslations } from "next-intl";
import { type ReactNode, useState } from "react";

import { Avatar } from "@/components/applicants/avatar";
import { EmptyApplicants } from "@/components/applicants/empty";
import { displayName, type Person } from "@/components/applicants/person";
import { useAmount, useShortSalary } from "@/components/applications/salary";
import { Empty } from "@/components/common/empty";
import { Input } from "@/components/common/input";
import { Select } from "@/components/common/select";
import { Skeleton } from "@/components/common/skeleton";
import { CopyLinkButton } from "@/components/jobs/share";
import { toLocale } from "@/i18n/config";

/** An applicant as the list shows them: their application, and who they are (null if unknown). */
export type ApplicantRow = Applicant & { person: Person | null };

/**
 * From md up, a row's cells line up as a table: photo, name, location, experience, salary,
 * applied. Below md, a row is a card: the photo centred beside the name and a line of the rest.
 */
const columns =
	"md:grid md:grid-cols-[2rem_minmax(0,2fr)_minmax(0,1.5fr)_5rem_7rem_6rem] md:items-center md:gap-4";

/**
 * A job's applicants, or the page saying there are none yet. The sort is in the URL and done by
 * the database; the name search is done here, since names live in Clerk.
 */
export function ApplicantList({
	jobId,
	rows,
	sort,
	link,
}: {
	/** The job they applied to. */
	jobId: string;
	/** Its applicants, in the sort's order. */
	rows: ApplicantRow[];
	/** The order the database listed them in. */
	sort: ApplicantSort;
	/** The job's public link while it is open; null once closed. */
	link: string | null;
}) {
	const t = useTranslations("applicants.search");
	const [query, setQuery] = useState("");
	if (rows.length === 0) return <NoApplicants link={link} />;

	return (
		<div className="flex flex-col gap-4">
			<div className="flex flex-wrap items-center justify-between gap-3">
				<SortBy jobId={jobId} sort={sort} />
				<Input
					type="search"
					value={query}
					onChange={(event) => setQuery(event.target.value)}
					aria-label={t("label")}
					placeholder={t("placeholder")}
					className="sm:w-64"
				/>
			</div>
			<Rows jobId={jobId} rows={rows.filter((row) => matches(row.person, query))} query={query} />
		</div>
	);
}

/** Keys for the skeleton's rows, which have no ids of their own. */
const SKELETON_ROWS = ["one", "two", "three", "four", "five"];

/**
 * The list while its page loads, drawn as the list is: the sort's label and the search beside
 * it, then the table, its header as it will show and its rows' cells in the same columns.
 */
export function ApplicantListSkeleton() {
	const t = useTranslations("applicants.sort");
	return (
		<div aria-hidden className="flex flex-col gap-4">
			<div className="flex flex-wrap items-center justify-between gap-3">
				<div className="flex items-center gap-2">
					<span className="text-body-sm text-mute">{t("label")}</span>
					<Skeleton className="h-9 w-40" />
				</div>
				<Skeleton className="h-9 w-full sm:w-64" />
			</div>
			<div className="overflow-hidden rounded-md border border-hairline bg-canvas-elevated">
				<Header />
				<ul>
					{SKELETON_ROWS.map((row) => (
						<RowSkeleton key={row} />
					))}
				</ul>
			</div>
		</div>
	);
}

/** A row while it loads: the photo, then a cell per column, as Row lays them out. */
function RowSkeleton() {
	return (
		<li className="border-b border-hairline last:border-b-0">
			<div className={cx("flex items-center gap-3 px-6 py-3", columns)}>
				<Skeleton className="size-8 shrink-0 rounded-full!" />
				<span className="flex min-w-0 flex-1 flex-col gap-1 md:contents">
					<Skeleton className="h-4 w-36" />
					<span className="flex gap-3 md:contents">
						<Skeleton className="h-4 w-28" />
						<Skeleton className="h-4 w-12" />
						<Skeleton className="h-4 w-20" />
						<Skeleton className="h-4 w-20" />
					</span>
				</span>
			</div>
		</li>
	);
}

/**
 * Whether the name matches what was typed, ignoring case and Arabic letter forms: "ساره"
 * matches "سارة أحمد". Nothing typed matches everyone; a person without a name, no one.
 */
function matches(person: Person | null, query: string): boolean {
	const text = searchable(query);
	if (text === "") return true;
	if (person === null || person.name === null) return false;
	return searchable(person.name).includes(text);
}

/** The order the applicants are listed in, kept in the URL (?sort=), under its label. */
function SortBy({ jobId, sort }: { jobId: string; sort: ApplicantSort }) {
	const t = useTranslations("applicants.sort");
	const router = useRouter();

	/** Lists them again in the order picked, in place of this page in the history. */
	function change(value: string | null) {
		if (value === null) return;
		router.replace(route("rApplicants", { id: jobId }, { query: { sort: value } }));
	}

	return (
		<div className="flex items-center gap-2">
			<label htmlFor="sort" className="text-body-sm text-mute">
				{t("label")}
			</label>
			<Select
				id="sort"
				value={sort}
				options={APPLICANT_SORTS.map((value) => ({ value, label: t(value) }))}
				onChange={change}
				className="w-40"
			/>
		</div>
	);
}

/** The applicants the search leaves, under the table's header; a line saying none match it. */
function Rows({ jobId, rows, query }: { jobId: string; rows: ApplicantRow[]; query: string }) {
	const t = useTranslations("applicants");
	if (rows.length === 0) return <p className="text-body-md text-body">{t("noMatch", { query })}</p>;

	return (
		<div className="overflow-hidden rounded-md border border-hairline bg-canvas-elevated">
			<Header />
			<ul>
				{rows.map((row) => (
					<Row key={row.id} jobId={jobId} row={row} />
				))}
			</ul>
		</div>
	);
}

/** The table's column names, from md up; hidden from screen readers, as each cell says its own. */
function Header() {
	const t = useTranslations("applicants.columns");
	return (
		<div
			aria-hidden
			className={cx("hidden border-b border-hairline px-6 py-2 text-body-sm text-mute", columns)}
		>
			<span className="col-span-2">{t("name")}</span>
			<span>{t("location")}</span>
			<span>{t("experience")}</span>
			<span>{t("salary")}</span>
			<span>{t("applied")}</span>
		</div>
	);
}

/**
 * An applicant's row, opening their application: their photo, name, place, years of experience,
 * expected salary, and how long ago they applied.
 */
function Row({ jobId, row }: { jobId: string; row: ApplicantRow }) {
	const t = useTranslations("applicants");
	const format = useFormatter();
	const now = useNow();
	const locale = toLocale(useLocale());
	const salary = useShortSalary(row);

	return (
		<li className="border-b border-hairline transition-colors last:border-b-0 hover:bg-hairline-soft">
			<Link
				href={route("rApplicant", { id: jobId, applicationId: row.id })}
				data-track="open-applicant"
				className={cx("flex items-center gap-3 px-6 py-3", columns)}
			>
				<Avatar person={row.person} size={32} />
				<span className="flex min-w-0 flex-col gap-1 md:contents">
					<span className="truncate text-label-sm text-ink">
						<bdi>{displayName(row.person, t("unnamed"))}</bdi>
					</span>
					<span className="flex flex-wrap gap-x-3 text-body-sm text-mute md:contents md:text-body-md md:text-body">
						<span className="truncate">
							<bdi>{locationLabel(row.location, locale)}</bdi>
						</span>
						<Years years={row.experienceYears} />
						<span>{salary}</span>
						<time dateTime={new Date(row.createdAt).toISOString()}>
							{format.relativeTime(row.createdAt, now)}
						</time>
					</span>
				</span>
			</Link>
		</li>
	);
}

/** "5 yrs"; an empty cell for a candidate who never gave theirs. */
function Years({ years }: { years: number | null }) {
	const t = useTranslations("applicants");
	const amount = useAmount();
	if (years === null) return <span />;
	return <span>{t("years", { count: years, years: amount(years) })}</span>;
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
