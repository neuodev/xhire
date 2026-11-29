"use client";

import { route } from "@xhire/common";
import { Building2 } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useCallback, useState } from "react";

import { Money } from "@/components/billing/money";
import {
	ListNone,
	ListRows,
	RowDate,
	RowName,
	RowText,
	rowVariants,
} from "@/components/common/list";
import { NextPage } from "@/components/jobs/paging";
import type { CompanyPage, CompanyRow } from "@/server/companies";

/** /admin's list of every company on the platform (CompanyList), scrolled a page at a time. */

/**
 * Every company on the platform in /admin, as a Linear list across the page (DESIGN.md §7): one 36px
 * row per company, the newest first, each opening its own page, how many there are being in the navbar
 * over it (page.tsx). As in an issue row, only the name is the row's title, 13px in weight 500; what
 * follows it is 12px in grey. The first page comes from the server, and each next one loads as the
 * list's end scrolls into view, after the last one read, so none repeats. Key it by its search, so a
 * new one starts a new list. The action comes from the page (server/admin.ts), so stories can stand
 * in for it.
 *
 *   ▦  Xhire               1 member                 0 EGP   Oct 17
 *   ▦  Xsocial             2 members          102,432 EGP    Oct 2
 */
export function CompanyList({
	initial,
	query,
	loadCompanies,
}: {
	/** The first page, read by the server. */
	initial: CompanyPage;
	/** The search the list is of; empty for every company. */
	query: string;
	/** Loads the page after a cursor, for the same search (server/admin.ts). */
	loadCompanies(search: { query: string; after: string }): Promise<CompanyPage>;
}) {
	/** The companies shown so far, a page added each time the end comes into view. */
	const [companies, setCompanies] = useState(initial.companies);
	/** Where the next page starts; null after the last. */
	const [next, setNext] = useState(initial.next);

	/** The same function while the search is, so NextPage does not watch the end afresh. */
	const load = useCallback(
		(after: string) => loadCompanies({ query, after }),
		[loadCompanies, query],
	);

	/** Adds the next page's companies under the ones shown, and where the page after it starts. */
	function append(page: CompanyPage) {
		setCompanies((current) => [...current, ...page.companies]);
		setNext(page.next);
	}

	return (
		<section className="flex flex-col">
			<Companies companies={companies} next={next} load={load} onLoad={append} />
		</section>
	);
}

/** The company rows' props. */
type CompaniesProps = {
	/** The companies shown so far. */
	companies: CompanyRow[];
	/** Where the next page starts; null after the last. */
	next: string | null;
	/** Loads the page after the cursor `next` gave. */
	load(after: string): Promise<CompanyPage>;
	/** Told the page once it has loaded. */
	onLoad(page: CompanyPage): void;
};

/** The companies' rows, then the next page on its way; that none matches, when the search finds none. */
function Companies({ companies, next, load, onLoad }: CompaniesProps) {
	const t = useTranslations("admin.companies");
	if (companies.length === 0) return <ListNone text={t("empty")} />;
	return (
		<ListRows>
			{companies.map((company) => (
				<CompanyItem key={company.id} company={company} />
			))}
			<NextPage
				key={next}
				from={next}
				load={load}
				onLoad={onLoad}
				label={t("loading")}
				look="list"
			/>
		</ListRows>
	);
}

/**
 * A company as one row, opening its page: its name, how many members it has, its available credit, and
 * the day it joined.
 */
function CompanyItem({
	company,
}: {
	/** The company the row shows. */
	company: CompanyRow;
}) {
	const t = useTranslations("admin.companies");
	return (
		<li>
			<Link
				href={route("adminCompany", { id: company.id })}
				data-track="open-company"
				className={rowVariants()}
			>
				<Building2 className="size-4 shrink-0 text-mute" aria-hidden />
				<RowText name={<RowName>{company.name}</RowName>}>
					{t("members", { count: company.memberCount })}
				</RowText>
				<span className="shrink-0 text-body-sm text-mute tabular-nums">
					<Money egp={company.balance.available} />
				</span>
				<RowDate at={company.createdAt} />
			</Link>
		</li>
	);
}
