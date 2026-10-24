import { route } from "@xhire/common";
import { Building2 } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";

import { Money } from "@/components/billing/money";
import {
	ListHeader,
	ListNone,
	ListRows,
	RowDate,
	RowText,
	rowVariants,
} from "@/components/common/list";
import type { CompanyPage, CompanyRow } from "@/server/companies";

/**
 * Every company on the platform in /admin, as a Linear list across the page: a group row saying
 * how many there are and in what order, then one dense row per company, the newest first, each
 * opening its own page, and the way to the pages around this one.
 *
 *   8 companies   The newest first.
 *   ▦  Xhire               1 member                 0 EGP   Oct 17
 *   ▦  Ghait Foundation    1 member           102,432 EGP    Oct 2
 *                    ‹ Previous   Page 1 of 2   Next ›
 */

/** A page of companies under their group row, then the way to the pages around it. */
export function CompanyList({ list, query }: { list: CompanyPage; query: string }) {
	const t = useTranslations("admin.companies");
	return (
		<section className="flex flex-col">
			<ListHeader count={t("count", { count: list.total })} detail={t("order")} />
			<Companies companies={list.companies} />
			<Paging list={list} query={query} />
		</section>
	);
}

/** The companies' rows; that none matches, when the search finds none. */
function Companies({ companies }: { companies: CompanyRow[] }) {
	const t = useTranslations("admin.companies");
	if (companies.length === 0) return <ListNone text={t("empty")} />;
	return (
		<ListRows>
			{companies.map((company) => (
				<CompanyItem key={company.id} company={company} />
			))}
		</ListRows>
	);
}

/**
 * A company as one dense line, opening its page: its name, how many members it has in grey, its
 * available credit, and the day it joined.
 */
function CompanyItem({ company }: { company: CompanyRow }) {
	const t = useTranslations("admin.companies");
	return (
		<li>
			<Link
				href={route("adminCompany", { id: company.id })}
				data-track="open-company"
				className={rowVariants()}
			>
				<Building2 className="size-4 shrink-0 text-mute" aria-hidden />
				<RowText
					name={
						<span dir="auto" className="max-w-[45%] shrink-0 truncate text-body-md text-ink">
							<bdi>{company.name}</bdi>
						</span>
					}
				>
					{t("members", { count: company.members })}
				</RowText>
				<span className="shrink-0 text-body-md text-ink tabular-nums">
					<Money piastres={company.balance.available} />
				</span>
				<RowDate at={company.createdAt} />
			</Link>
		</li>
	);
}

/**
 * The links to the page before and after this one, each only where there is one, around which
 * page this is, under the rows; nothing while every company fits on one page.
 */
function Paging({ list, query }: { list: CompanyPage; query: string }) {
	const t = useTranslations("admin.companies");
	if (list.pages === 1) return null;
	return (
		<nav
			aria-label={t("pages")}
			className="flex items-center justify-between gap-4 border-t border-hairline px-6 py-2.5"
		>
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
			className="flex h-7 items-center rounded-sm px-2.5 text-label-sm text-mute transition-colors hover:bg-hairline-soft hover:text-ink"
		>
			{label}
		</Link>
	);
}
