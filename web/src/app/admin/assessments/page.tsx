import { route } from "@xhire/common";
import { models } from "@xhire/db/worker";
import { Plus } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { requireManagement } from "@/auth/management";
import { ListSearch } from "@/components/admin/search";
import { FiltersSchema, listParams } from "@/components/assessments/curated/address";
import { AssessmentList } from "@/components/assessments/curated/list";
import { ButtonLink } from "@/components/common/button";
import { Navbar } from "@/components/navbar";

/**
 * The curated assessments, drafts and published, as a Linear list across the page, filtered by the
 * address (?status=draft&category=backend&level=hard&query=rate), each opening its editor; the
 * search and the way to start one are in the navbar, at its 24px size (sm). Read on every visit.
 */
export default async function AdminAssessmentsPage({
	searchParams,
}: {
	/** The page's query, its filters: ?status=draft&category=backend. */
	searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
	await requireManagement();
	const t = await getTranslations("admin.assessments");
	const tl = await getTranslations("assessment.library");
	/** The filters the address asks for, and the assessments they keep. */
	const filters = FiltersSchema.parse(await searchParams);
	const list = await models.assessments.curated.list(filters);

	return (
		<div className="flex min-h-full shrink-0 flex-col">
			<Navbar crumbs={[{ label: t("title") }]}>
				<ListSearch
					to="adminAssessments"
					query={filters.query}
					keep={listParams({ ...filters, query: "" })}
					label={tl("search")}
					placeholder={tl("searchPlaceholder")}
				/>
				<ButtonLink href={route("adminNewAssessment")} size="sm" track="new-assessment">
					<Plus className="size-4" aria-hidden />
					{t("new")}
				</ButtonLink>
			</Navbar>
			<AssessmentList list={list} filters={filters} />
		</div>
	);
}
