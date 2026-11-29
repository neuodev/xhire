import { models } from "@xhire/db/worker";
import { getTranslations } from "next-intl/server";
import { z } from "zod";

import { requireManagement } from "@/auth/management";
import { CompanyList } from "@/components/admin/companies";
import { ListSearch } from "@/components/admin/search";
import { ListSummary } from "@/components/common/list";
import { Navbar } from "@/components/navbar";
import { loadCompanies } from "@/server/admin";
import { listCompanies } from "@/server/companies";

/**
 * What the companies page reads from its URL: the search. Anything else there (a typo, an old link)
 * is every company:
 *   ?query=xhire → { query: "xhire" }
 *   ?page=2      → { query: "" }
 */
const SearchSchema = z.object({
	/** The words a company's name holds, trimmed; empty for every company. */
	query: z.string().trim().catch(""),
});

/**
 * Every company on the platform, newest first, as a Linear list across the page that loads more as
 * it scrolls, with how many there are and the search to find one by name in the navbar.
 */
export default async function AdminPage({
	searchParams,
}: {
	/** The page's query: the search (?query=xhire). */
	searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
	await requireManagement();
	const t = await getTranslations("admin.companies");
	/** The search in the URL, the first page it finds, and how many it finds in all. */
	const search = SearchSchema.parse(await searchParams);
	const [list, total] = await Promise.all([
		listCompanies({ query: search.query, after: null }),
		models.organizations.count(search.query),
	]);

	return (
		<div className="flex min-h-full shrink-0 flex-col">
			<Navbar crumbs={[{ label: t("title") }]}>
				<ListSummary count={t("count", { count: total })} detail={t("order")} />
				<ListSearch
					to="admin"
					query={search.query}
					label={t("search")}
					placeholder={t("searchPlaceholder")}
				/>
			</Navbar>
			<CompanyList
				key={search.query}
				initial={list}
				query={search.query}
				loadCompanies={loadCompanies}
			/>
		</div>
	);
}
