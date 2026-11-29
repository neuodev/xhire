import { route } from "@xhire/common";
import { models } from "@xhire/db/worker";
import { Plus } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { requireManagement } from "@/auth/management";
import { ListSearch } from "@/components/admin/search";
import { ButtonLink } from "@/components/common/button";
import { Navbar } from "@/components/navbar";
import { FiltersSchema, listParams } from "@/components/questions/curated/address";
import { QuestionList } from "@/components/questions/curated/list";

/**
 * Our questions, drafts and published, as a Linear list across the page a page at a time, filtered
 * by the address (?status=draft&difficulty=hard&topic=Array&query=two&page=2), each opening its
 * editor; the search and the way to start one are in the navbar, at its 24px size (sm). Read on
 * every visit.
 */
export default async function AdminQuestionsPage({
	searchParams,
}: {
	/** The page's query, its filters and page: ?status=draft&page=2. */
	searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
	await requireManagement();
	const t = await getTranslations("admin.questions");
	const tl = await getTranslations("question.library");
	/** The filters the address asks for, the page of questions they keep, and every topic. */
	const filters = FiltersSchema.parse(await searchParams);
	const [list, topics] = await Promise.all([
		models.questions.curated.list(filters),
		models.questions.curated.topics(),
	]);

	return (
		<div className="flex min-h-full shrink-0 flex-col">
			<Navbar crumbs={[{ label: t("title") }]}>
				<ListSearch
					to="adminQuestions"
					query={filters.query}
					keep={listParams({ ...filters, query: "", page: 1 })}
					label={tl("search")}
					placeholder={tl("searchPlaceholder")}
				/>
				<ButtonLink href={route("adminNewQuestion")} size="sm" track="new-question">
					<Plus className="size-4" aria-hidden />
					{t("new")}
				</ButtonLink>
			</Navbar>
			<QuestionList list={list} filters={filters} topics={topics} />
		</div>
	);
}
