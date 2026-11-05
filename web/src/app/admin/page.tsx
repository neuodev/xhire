import { getTranslations } from "next-intl/server";
import { z } from "zod";

import { requireManagement } from "@/auth/management";
import { CompanyList } from "@/components/admin/companies";
import { ListSearch } from "@/components/admin/search";
import { ListSummary } from "@/components/common/list";
import { Navbar } from "@/components/navbar";
import { listCompanies } from "@/server/companies";

/**
 * What the companies page reads from its URL: the search. Anything else there (a typo, an old link)
 * is every company:
 *   ?query=nile  → { query: "nile" }
 *   ?page=2      → { query: "" }
 */
const SearchSchema = z.object({ query: z.string().trim().catch("") });

/** The first page starts at the first company. */
const FIRST_COMPANY = 0;

/**
 * Every company on the platform, newest first, as a Linear list across the page that loads more as
 * it scrolls, with how many there are and the search to find one by name in the navbar.
 */
export default async function AdminPage({
	searchParams,
}: {
	searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
	await requireManagement();
	const t = await getTranslations("admin.companies");
	/** The search in the URL, and the first page it finds. */
	const search = SearchSchema.parse(await searchParams);
	const list = await listCompanies({ query: search.query, from: FIRST_COMPANY });

	return (
		<div className="flex min-h-full shrink-0 flex-col">
			<Navbar crumbs={[{ label: t("title") }]}>
				<ListSummary count={t("count", { count: list.total })} detail={t("order")} />
				<ListSearch
					to="admin"
					query={search.query}
					label={t("search")}
					placeholder={t("searchPlaceholder")}
				/>
			</Navbar>
			<CompanyList key={search.query} initial={list} query={search.query} />
		</div>
	);
}
