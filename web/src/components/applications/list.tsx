"use client";

import { route } from "@xhire/common";
import type { ApplicationView } from "@xhire/db/schemas";
import Link from "next/link";
import { useTranslations } from "next-intl";

import { ButtonLink } from "@/components/common/button";
import { Empty, EmptyCards } from "@/components/common/empty";
import { ListRows, RowDate, rowVariants } from "@/components/common/list";
import { RowBasics, RowTitle } from "@/components/jobs/row";

/**
 * The candidate's applications, latest first, as a Linear list across the page (common/list.tsx):
 * one dense 36px line each, lit in a rounded block on hover, leading to where it stands.
 *
 *   Senior Full Stack Engineer   Senior · Full-time · Hybrid                       14 Oct
 */
export function ApplicationList({ applications }: { applications: ApplicationView[] }) {
	return (
		<ListRows>
			{applications.map((application) => (
				<ApplicationRow key={application.id} application={application} />
			))}
		</ListRows>
	);
}

/**
 * One application's line: its job's title and basics in grey (jobs/row.tsx), and the day it was
 * sent at the end, the whole date on hover.
 */
function ApplicationRow({ application }: { application: ApplicationView }) {
	return (
		<li>
			<Link
				href={route("cApplication", { id: application.id })}
				data-track="open-application"
				className={rowVariants()}
			>
				<RowTitle role={application.job.role} />
				<RowBasics job={application.job} />
				<RowDate at={application.createdAt} />
			</Link>
		</li>
	);
}

/**
 * The page while the candidate has applied to nothing, as Linear introduces an empty page: their
 * applications, that there are none yet, and the way to the jobs open to them.
 */
export function NoApplications() {
	const t = useTranslations("applications");
	return (
		<Empty
			picture={<EmptyApplications />}
			title={t("title")}
			intro={t("empty")}
			action={
				<ButtonLink href={route("cJobs")} track="browse-jobs">
					{t("browse")}
				</ButtonLink>
			}
		/>
	);
}

/** Application cards stacked (EmptyCards), the front one a sent CV: its title and lines of text. */
function EmptyApplications() {
	return (
		<EmptyCards>
			<rect x="22" y="44" width="24" height="30" rx="3" opacity=".6" />
			<line x1="56" y1="50" x2="118" y2="50" strokeWidth="3" />
			<line x1="56" y1="64" x2="102" y2="64" strokeDasharray="4 5" opacity=".5" />
			<line x1="22" y1="90" x2="124" y2="90" strokeDasharray="4 5" opacity=".5" />
			<line x1="22" y1="104" x2="90" y2="104" strokeDasharray="4 5" opacity=".5" />
		</EmptyCards>
	);
}
