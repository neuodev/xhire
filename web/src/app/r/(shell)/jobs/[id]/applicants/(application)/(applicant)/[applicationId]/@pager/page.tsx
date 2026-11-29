import { models } from "@xhire/db/worker";
import { cookies } from "next/headers";

import { ApplicationPager } from "@/components/applicants/application/pager";
import { DISPLAY_COOKIE, readDisplay, stageOrderOf } from "@/components/applicants/display";
import { parseListFilters } from "@/components/applicants/query";
import type { SearchParams } from "@/components/common/query";
import { readRecruiter } from "@/server/applicant";
import { requireParams } from "@/server/params";

/**
 * The pager in an application's navbar (its layout.tsx), on to the applicants around it in the
 * list it was opened from: the list's filters, in the URL, read as the list reads them
 * (parseListFilters), and its display, in the cookie (its sort, and its stages when grouped). A
 * slot of its own, as a layout is not given the query; read by keyset
 * (Applications.neighboursForJob), so moving between the tabs, which renders it again, costs a few
 * small reads.
 */
export default async function PagerSlot({
	params,
	searchParams,
}: {
	params: Promise<{ id: string; applicationId: string }>;
	searchParams: Promise<SearchParams>;
}) {
	const ids = await requireParams("rApplicant", params);
	const { orgId } = await readRecruiter();
	const [places, query, store] = await Promise.all([
		models.applications.placesForJob(orgId, ids.id),
		searchParams,
		cookies(),
	]);
	const display = readDisplay(store.get(DISPLAY_COOKIE)?.value);
	const neighbours = await models.applications.neighboursForJob({
		orgId,
		jobId: ids.id,
		id: ids.applicationId,
		filters: parseListFilters(query, places),
		sort: display.sort,
		stages: stageOrderOf(display),
	});
	return <ApplicationPager jobId={ids.id} neighbours={neighbours} />;
}
