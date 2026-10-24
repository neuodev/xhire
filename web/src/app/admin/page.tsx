import { getTranslations } from "next-intl/server";
import { z } from "zod";

import { requireManagement } from "@/auth/management";
import { CompanyList, CompanySearch } from "@/components/admin/companies";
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

/** Every company on the platform, newest first, a page at a time, found by name. */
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
		<>
			<Navbar crumbs={[{ label: t("title") }]} />
			<section className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-8 py-8">
				<header className="flex flex-wrap items-center justify-between gap-4">
					<h1 className="text-heading-lg text-ink">{t("title")}</h1>
					<CompanySearch query={query} />
				</header>
				<CompanyList list={list} query={query} />
			</section>
		</>
	);
}
