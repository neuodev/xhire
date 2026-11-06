import type { ListedApplication } from "@xhire/db/schemas";
import { models } from "@xhire/db/worker";
import { getTranslations } from "next-intl/server";

import { readCandidate } from "@/auth/candidate";
import { ApplicationList, NoApplications } from "@/components/applications/list";
import { SignUpPrompt } from "@/components/candidates/signup";
import { Navbar } from "@/components/navbar";

/**
 * The jobs the candidate applied to, as a Linear list under the navbar grouped by the stage each
 * application has reached, the latest stage first, each row saying where it stands and putting
 * the candidate's next step at hand (components/applications/list.tsx). With none yet, the page
 * introduces them instead, in the middle of the space under the navbar, and leads to the jobs open
 * to them. A signed-out visitor is asked to create an account instead.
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

/**
 * The applications' list, where each stands read as the page is drawn, or their introduction
 * while there are none.
 */
function Applications({ applications }: { applications: ListedApplication[] }) {
	if (applications.length === 0) return <NoApplications />;
	return <ApplicationList applications={applications} now={Date.now()} />;
}
