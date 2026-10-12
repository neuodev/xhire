"use client";

import { route } from "@xhire/common";
import type { ApplicationView } from "@xhire/db/schemas";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";

import { Basics, Title } from "@/components/jobs/row";

/** The candidate's applications, latest first, each leading to where it stands. */
export function ApplicationList({ applications }: { applications: ApplicationView[] }) {
	return (
		<ul className="flex flex-col overflow-hidden rounded-md border border-hairline bg-canvas-elevated">
			{applications.map((application) => (
				<ApplicationRow key={application.id} application={application} />
			))}
		</ul>
	);
}

/** One application: its job's title and basics, and when it was sent. */
function ApplicationRow({ application }: { application: ApplicationView }) {
	const t = useTranslations("applications");
	const format = useFormatter();
	const date = format.dateTime(application.createdAt, { dateStyle: "medium" });
	return (
		<li className="border-b border-hairline transition-colors last:border-b-0 hover:bg-hairline-soft">
			<Link
				href={route("cApplication", { id: application.id })}
				data-track="open-application"
				className="flex items-center gap-4 px-6 py-4"
			>
				<span className="flex min-w-0 flex-1 flex-col gap-1.5">
					<Title role={application.job.role} />
					<Basics job={application.job} />
				</span>
				<span className="shrink-0 text-body-sm text-mute">{t("appliedOn", { date })}</span>
			</Link>
		</li>
	);
}
