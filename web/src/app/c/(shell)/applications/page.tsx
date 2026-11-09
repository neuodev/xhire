/**
 * The jobs the candidate applied to, in the view they last picked (its cookie, applications/view.ts)
 * and narrowed by the filters in the URL (applications/query.ts): a Linear list grouped by the stage
 * each application has reached, the latest stage first, or a board of a column per stage; each says
 * where it stands and puts the candidate's next step at hand (components/applications/views.tsx).
 * With none yet, the page introduces them instead, in the middle of the space under the navbar, and
 * leads to the jobs open to them. A signed-out visitor is asked to create an account instead.
 */

import { models } from "@xhire/db/worker";
import { cookies } from "next/headers";
import { getTranslations } from "next-intl/server";

import { EMPTY_COOKIE, readEmpty, readView, VIEW_COOKIE } from "@/applications/view";
import { readCandidate } from "@/auth/candidate";
import { NoApplications } from "@/components/applications/list";
import { parseFilters } from "@/components/applications/query";
import { ApplicationViews } from "@/components/applications/views";
import { SignUpPrompt } from "@/components/candidates/signup";
import type { SearchParams } from "@/components/common/query";
import { Navbar } from "@/components/navbar";

/** The page, as its overview says. */
export default async function ApplicationsPage({
	searchParams,
}: {
	searchParams: Promise<SearchParams>;
}) {
	const candidate = await readCandidate();
	const t = await getTranslations("applications");

	/** A signed-out visitor has no applications to read. */
	if (candidate === null)
		return (
			<div className="flex min-h-full shrink-0 flex-col">
				<Navbar crumbs={[{ label: t("title") }]} />
				<SignUpPrompt title={t("title")} intro={t("signUp")} page="cApplications" />
			</div>
		);

	/** Their applications, and how they left the page. */
	const [applications, jar, params] = await Promise.all([
		models.applications.list(candidate.userId),
		cookies(),
		searchParams,
	]);

	/** With none yet, the page introduces them. */
	if (applications.length === 0)
		return (
			<div className="flex min-h-full flex-col">
				<Navbar crumbs={[{ label: t("title") }]} />
				<NoApplications />
			</div>
		);

	return (
		<div className="flex min-h-full flex-col">
			<ApplicationViews
				applications={applications}
				now={Date.now()}
				initial={readView(jar.get(VIEW_COOKIE)?.value)}
				empty={readEmpty(jar.get(EMPTY_COOKIE)?.value)}
				filters={parseFilters(params)}
			/>
		</div>
	);
}
