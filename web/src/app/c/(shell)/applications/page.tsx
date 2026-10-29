import type { ApplicationView } from "@xhire/db/schemas";
import { models } from "@xhire/db/worker";
import { getTranslations } from "next-intl/server";

import { requireCandidate } from "@/auth/candidate";
import { ApplicationList, NoApplications } from "@/components/applications/list";
import { Navbar } from "@/components/navbar";

/**
 * The jobs the candidate applied to, latest first, as a Linear list under the navbar, each
 * leading to where its application stands. With none yet, the page introduces them instead, in
 * the middle of the space under the navbar, and leads to the jobs open to them.
 */
export default async function ApplicationsPage() {
	const { userId } = await requireCandidate();
	const t = await getTranslations("applications");
	const applications = await models.applications.list(userId);

	return (
		<div className="flex min-h-full flex-col">
			<Navbar crumbs={[{ label: t("title") }]} />
			<Applications applications={applications} />
		</div>
	);
}

/** The applications' list, or their introduction while there are none. */
function Applications({ applications }: { applications: ApplicationView[] }) {
	if (applications.length === 0) return <NoApplications />;
	return <ApplicationList applications={applications} />;
}
