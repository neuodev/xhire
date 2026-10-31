"use client";

import { route } from "@xhire/common";
import type { ApplicationView } from "@xhire/db/schemas";
import Link from "next/link";
import { useTranslations } from "next-intl";

import empty from "@/components/applications/drawings/empty.svg";
import { ButtonLink } from "@/components/common/button";
import { Empty } from "@/components/common/empty";
import { ListRows, RowDate, rowVariants } from "@/components/common/list";
import { Picture } from "@/components/common/picture";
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

/**
 * A job card, its title, two chips and its status ring, with a dashed card behind it for the
 * next (drawings/empty.svg). The view is cropped to the strokes (from 0.25), so the front card
 * lines up with the text under it, mirrored in right-to-left pages, where the text starts on the
 * right.
 */
function EmptyApplications() {
	return <Picture src={empty} className="rtl:-scale-x-100" />;
}
