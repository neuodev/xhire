import type { ApplicationView } from "@xhire/db/schemas";
import { models } from "@xhire/db/worker";
import { getTranslations } from "next-intl/server";

import { readCandidate } from "@/auth/candidate";
import { ApplicationList, NoApplications } from "@/components/applications/list";
import { SignUpPrompt } from "@/components/candidates/signup";
import { Navbar } from "@/components/navbar";

/**
 * The jobs the candidate applied to, latest first, as a Linear list under the navbar, each
 * leading to where its application stands. With none yet, the page introduces them instead, in
 * the middle of the space under the navbar, and leads to the jobs open to them. A signed-out
 * visitor is asked to create an account instead.
 */
export default async function ApplicationsPage() {
	const candidate = await readCandidate();
	const t = await getTranslations("applications");
	if (candidate === null)
		return (
			<div className="flex min-h-full flex-col">
				<Navbar crumbs={[{ label: t("title") }]} />
				<SignUpPrompt title={t("title")} intro={t("signUp")} page="cApplications" />
			</div>
		);
	const applications = await models.applications.list(candidate.userId);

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
