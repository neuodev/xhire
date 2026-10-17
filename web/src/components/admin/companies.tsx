import { route } from "@xhire/common";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";

import { Money } from "@/components/billing/money";
import { Input } from "@/components/common/input";
import type { CompanyPage, CompanyRow } from "@/server/companies";

/**
 * Finding a company by name, as the applicants page finds a person: the field alone, sent with
 * Enter. A plain GET form, so it works before hydration, and the search stays in the URL
 * (/admin?query=nile) to share or reload.
 */
export function CompanySearch({ query }: { query: string }) {
	const t = useTranslations("admin.companies");
	return (
		<form action={route("admin")} className="w-full sm:w-64">
			<label htmlFor="query" className="sr-only">
				{t("search")}
			</label>
			<Input
				id="query"
				name="query"
				type="search"
				defaultValue={query}
				placeholder={t("searchPlaceholder")}
			/>
		</form>
	);
}

/** A page of companies, each linking to its own page, then the way to the pages around it. */
export function CompanyList({ list, query }: { list: CompanyPage; query: string }) {
	const t = useTranslations("admin.companies");
	if (list.companies.length === 0) return <p className="text-body-md text-body">{t("empty")}</p>;
	return (
		<div className="flex flex-col gap-4">
			<ul className="flex flex-col overflow-hidden rounded-md border border-hairline bg-canvas-elevated">
				{list.companies.map((company) => (
					<CompanyItem key={company.id} company={company} />
				))}
			</ul>
			<Paging list={list} query={query} />
		</div>
	);
}

/** A company's row: its name, members and when it joined, and its available credit. */
function CompanyItem({ company }: { company: CompanyRow }) {
	const t = useTranslations("admin.companies");
	const format = useFormatter();
	return (
		<li className="border-b border-hairline transition-colors last:border-b-0 hover:bg-hairline-soft">
			<Link
				href={route("adminCompany", { id: company.id })}
				data-track="open-company"
				className="flex items-center justify-between gap-4 px-6 py-4"
			>
				<span className="flex min-w-0 flex-col gap-1">
					<span className="truncate text-label-sm text-ink">
						<bdi>{company.name}</bdi>
					</span>
					<span className="text-body-sm text-mute">
						{t("summary", {
							members: company.members,
							joined: format.dateTime(company.createdAt, { dateStyle: "medium" }),
						})}
					</span>
				</span>
				<span className="shrink-0 text-label-sm text-ink">
					<Money piastres={company.balance.available} />
				</span>
			</Link>
		</li>
	);
}

/** The links to the page before and after this one, each only where there is one. */
function Paging({ list, query }: { list: CompanyPage; query: string }) {
	const t = useTranslations("admin.companies");
	return (
		<nav aria-label={t("pages")} className="flex items-center justify-between gap-4">
			<PageLink page={list.page - 1} pages={list.pages} query={query} label={t("previous")} />
			<span className="text-body-sm text-mute">
				{t("page", { page: list.page, pages: list.pages })}
			</span>
			<PageLink page={list.page + 1} pages={list.pages} query={query} label={t("next")} />
		</nav>
	);
}

/** A link to page `page` of the same search; an empty spot when there is no such page. */
function PageLink({
	page,
	pages,
	query,
	label,
}: {
	page: number;
	pages: number;
	query: string;
	label: string;
}) {
	if (page < 1 || page > pages) return <span />;
	return (
		<Link
			href={route("admin", {}, { query: { query, page: String(page) } })}
			data-track="companies-page"
			className="rounded-sm border border-hairline bg-canvas-elevated px-2 py-1 text-body-md text-ink hover:bg-hairline-soft"
		>
			{label}
		</Link>
	);
}
