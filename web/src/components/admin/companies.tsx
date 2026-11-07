import { route } from "@xhire/common";
import { Building2 } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";

import { Money } from "@/components/billing/money";
import {
	ListHeader,
	ListNone,
	ListPaging,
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
 *                          ‹  Page 1 of 2  ›
 */

/** A page of companies under their group row, then the way to the pages around it. */
export function CompanyList({ list, query }: { list: CompanyPage; query: string }) {
	const t = useTranslations("admin.companies");
	return (
		<section className="flex flex-col">
			<ListHeader count={t("count", { count: list.total })} detail={t("order")} />
			<Companies companies={list.companies} />
			<ListPaging
				page={list.page}
				pages={list.pages}
				href={(page) => route("admin", {}, { query: { query, page: String(page) } })}
				track="companies-page"
			/>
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
