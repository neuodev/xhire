import { getTranslations } from "next-intl/server";
import { z } from "zod";

import { requireManagement } from "@/auth/management";
import { CompanyList } from "@/components/admin/companies";
import { ListSearch } from "@/components/admin/search";
import { Navbar } from "@/components/navbar";
import { listCompanies } from "@/server/companies";

/**
 * What the companies page reads from its URL: the search, and the page, from 1. Anything else
 * there (a typo, an old link) is the first page of every company:
 *   ?query=nile&page=2  → { query: "nile", page: 2 }
 *   ?page=0, ?page=abc  → { query: "", page: 1 }
 */
const SearchSchema = z.object({
	query: z.string().trim().catch(""),
	page: z.coerce.number().int().positive().catch(1),
});

/**
 * Every company on the platform, newest first, a page at a time, as a Linear list across the
 * page, found by name with the search in the navbar.
 */
export default async function AdminPage({
	searchParams,
}: {
	searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
	await requireManagement();
	const t = await getTranslations("admin.companies");
	const { query, page } = SearchSchema.parse(await searchParams);
	const list = await listCompanies({ query, page });

	return (
		<div className="flex min-h-full shrink-0 flex-col">
			<Navbar crumbs={[{ label: t("title") }]}>
				<ListSearch
					to="admin"
					query={query}
					label={t("search")}
					placeholder={t("searchPlaceholder")}
				/>
			</Navbar>
			<CompanyList list={list} query={query} />
		</div>
	);
}
