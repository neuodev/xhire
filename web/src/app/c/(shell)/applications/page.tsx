import { route } from "@xhire/common";
import { models } from "@xhire/db/worker";
import { getTranslations } from "next-intl/server";

import { requireCandidate } from "@/auth/candidate";
import { ApplicationList } from "@/components/applications/list";
import { ButtonLink } from "@/components/common/button";
import { Navbar } from "@/components/navbar";

/**
 * The jobs the candidate applied to, latest first, each leading to where its application
 * stands. With none yet, the page says so and leads to the jobs open to them.
 */
export default async function ApplicationsPage() {
	const { userId } = await requireCandidate();
	const t = await getTranslations("applications");
	const applications = await models.applications.list(userId);

	return (
		<>
			<Navbar crumbs={[{ label: t("title") }]} />
			<section className="mx-auto flex max-w-5xl flex-col gap-6 px-8 py-8">
				<h1 className="text-heading-lg text-ink">{t("title")}</h1>
				<Applications applications={applications} />
			</section>
		</>
	);
}

async function Applications({
	applications,
}: {
	applications: Awaited<ReturnType<typeof models.applications.list>>;
}) {
	if (applications.length > 0) return <ApplicationList applications={applications} />;
	return <Empty />;
}

async function Empty() {
	const t = await getTranslations("applications");
	return (
		<div className="flex flex-col items-start gap-4 rounded-md border border-hairline bg-canvas-elevated p-6">
			<p className="text-body-lg text-body">{t("empty")}</p>
			<ButtonLink href={route("cJobs")} track="browse-jobs">
				{t("browse")}
			</ButtonLink>
		</div>
	);
}
