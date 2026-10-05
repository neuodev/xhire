import { route } from "@xhire/common";
import { type Job, models } from "@xhire/db";
import { Plus } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";

import { requireRecruiter } from "@/auth/recruiter";
import { Button } from "@/components/common/button";
import { Navbar } from "@/components/navbar";
import { createJob } from "@/server/jobs";

// The organization's jobs, newest first, and the way to start a new one: a form posting to a
// server action, so it works before hydration.
export default async function DashboardPage() {
	const { orgId } = await requireRecruiter();
	const t = await getTranslations("dashboard");
	const jobs = await models.jobs.list(orgId);

	return (
		<>
			<Navbar crumbs={[{ label: t("title") }]} />
			<section className="mx-auto flex max-w-5xl flex-col gap-6 px-8 py-8">
				<header className="flex items-center justify-between gap-4">
					<h1 className="text-heading-lg text-ink">{t("title")}</h1>
					<form action={createJob}>
						<Button type="submit">
							<Plus className="size-4" aria-hidden />
							{t("create")}
						</Button>
					</form>
				</header>
				<JobList jobs={jobs} />
			</section>
		</>
	);
}

async function JobList({ jobs }: { jobs: Job[] }) {
	const t = await getTranslations("dashboard");
	if (jobs.length === 0) return <p className="text-body-lg text-body">{t("empty")}</p>;

	return (
		<ul className="flex flex-col rounded-md border border-hairline bg-canvas-elevated">
			{jobs.map((job) => (
				<JobItem key={job.id} job={job} />
			))}
		</ul>
	);
}

async function JobItem({ job }: { job: Job }) {
	const t = await getTranslations("dashboard");
	return (
		<li className="border-b border-hairline last:border-b-0">
			<Link
				href={route("job", { id: job.id })}
				className="flex items-center justify-between gap-4 px-6 py-4"
			>
				<span dir="auto" className="text-label-sm text-ink">
					<JobTitle role={job.role} untitled={t("untitled")} />
				</span>
				<span className="text-mono-eyebrow text-mute">{t(`statuses.${job.status}`)}</span>
			</Link>
		</li>
	);
}

function JobTitle({ role, untitled }: { role: string | null; untitled: string }) {
	if (role === null) return untitled;
	return role;
}
