import { route, safe } from "@xhire/common";
import { VAULT_ENVS, type VaultAccess, type VaultFilter } from "@xhire/db/schemas";
import { CircleAlert, CircleDot } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";

import {
	ChipLink,
	ListBar,
	ListHeader,
	ListNone,
	ListRows,
	RowDate,
	RowText,
	rowVariants,
} from "@/components/common/list";
import { Tooltip } from "@/components/common/tooltip";
import { By, ByToken } from "@/components/vault/by";
import { ActionFilter } from "@/components/vault/filters";
import { nameOf } from "@/components/vault/people";
import { queryOf } from "@/components/vault/query";
import type { LogPage } from "@/vault/read";

/**
 * The vault's access log in /admin/vault/log, as a Linear list across the page: chips for the
 * environments, with the action filter at the bar's end; a group row saying which page this is
 * and how long the log keeps; then one dense row per access, the newest first, and the way to the
 * pages around this one.
 *
 *   (All) (Production) (Staging) (Local)                           [All actions ▾]
 *   Page 1   Every access to the vault in the last 30 days.
 *   ◉  Pulled APP_URL Local web  197.34.1.20 · Egypt · curl/8.7.1        (⚿)  24 Oct, 13:37
 *   ⚠  Denied  185.220.101.4 · T1                                         (⚿)  24 Oct, 13:36
 *   ◉  Viewed Production  ::1 · Mozilla/5.0 (Macintosh…                   (A)  24 Oct, 13:35
 */
export function AccessLog({
	log,
	filter,
	page,
	retention,
}: {
	log: LogPage;
	filter: VaultFilter;
	page: number;
	/** How long the log keeps an access, as its group row says it. */
	retention: string;
}) {
	const t = useTranslations("admin.vault");
	return (
		<section className="flex flex-col">
			<ListBar>
				<ChipLink
					href={route("adminVaultLog", {}, { query: queryOf({ ...filter, env: null }) })}
					label={t("log.allEnvs")}
					active={filter.env === null}
					track="vault-log-env"
				/>
				{VAULT_ENVS.map((env) => (
					<ChipLink
						key={env}
						href={route("adminVaultLog", {}, { query: queryOf({ ...filter, env }) })}
						label={t(`envs.${env}`)}
						active={filter.env === env}
						track="vault-log-env"
					/>
				))}
				<ActionFilter filter={filter} />
			</ListBar>
			<ListHeader count={t("log.page", { page })} detail={retention} />
			<Accesses log={log} />
			<Paging filter={filter} page={page} more={log.more} />
		</section>
	);
}

/** One row per access; that nothing is logged here, when nothing is. */
function Accesses({ log }: { log: LogPage }) {
	const t = useTranslations("admin.vault.log");
	if (log.accesses.length === 0) return <ListNone text={t("empty")} />;
	return (
		<ListRows>
			{log.accesses.map((access) => (
				<AccessRow key={access.id} access={access} log={log} />
			))}
		</ListRows>
	);
}

/**
 * One access as one dense line, as xsocial lists its leads: a denial's warning, else a dot; what
 * was done and what it touched; then where from, in grey: the IP, its country and the client, with
 * the request's ray id on hover, to find it in Cloudflare's logs; who did it (an admin's avatar, or
 * a token's key); and when, to the minute.
 */
function AccessRow({ access, log }: { access: VaultAccess; log: LogPage }) {
	return (
		<li className={rowVariants()}>
			<Mark denied={access.action === "deny"} />
			<RowText name={<What access={access} />}>
				<From access={access} />
			</RowText>
			<Who access={access} log={log} />
			<RowDate at={access.createdAt} time />
		</li>
	);
}

/** A denial's warning, in red; a dot for anything else. */
function Mark({ denied }: { denied: boolean }) {
	if (denied) return <CircleAlert className="size-4 shrink-0 text-error" aria-hidden />;
	return <CircleDot className="size-4 shrink-0 text-mute" aria-hidden />;
}

/**
 * Who did it: the admin's avatar; or a token's key, its name and start on hover; or, refused, the
 * key of a token no one knows.
 */
function Who({ access, log }: { access: VaultAccess; log: LogPage }) {
	const t = useTranslations("admin.vault");
	if (access.userId !== null) {
		const who = nameOf({ people: log.people, userId: access.userId, unknown: t("someone") });
		return <By people={log.people} userId={access.userId} label={who} />;
	}
	const token = access.tokenId === null ? undefined : log.tokens[access.tokenId];
	if (token === undefined) return <ByToken label={t("log.unknownToken")} />;
	return <ByToken label={`${t("log.token", { name: token.name })} · ${token.hint}…`} />;
}

/**
 * What was done, red for a denial, then what it touched, each part when it has one: the setting's
 * name, its environment, and the workspace (the one a pull asked for, or one an admin added or
 * removed).
 *   pull of LIVEKIT_URL for agents → "Pulled  LIVEKIT_URL  Local  agents"
 */
function What({ access }: { access: VaultAccess }) {
	const t = useTranslations("admin.vault");
	return (
		<span className="flex max-w-[55%] shrink-0 items-center gap-2 truncate">
			<span
				data-denied={access.action === "deny"}
				className="shrink-0 text-body-md text-ink data-[denied=true]:text-error"
			>
				{t(`log.actions.${access.action}`)}
			</span>
			<Code text={access.name} />
			<Place env={access.env} />
			<Code text={access.workspace} />
		</span>
	);
}

function Code({ text }: { text: string | null }) {
	if (text === null) return null;
	return (
		<code dir="ltr" className="truncate font-mono text-body-sm text-body">
			{text}
		</code>
	);
}

function Place({ env }: { env: VaultAccess["env"] }) {
	const t = useTranslations("admin.vault.envs");
	if (env === null) return null;
	return <span className="shrink-0 text-body-sm text-mute">{t(env)}</span>;
}

/**
 * Where it came from, each part it has after a dot: the IP, its country by name, and the client.
 *   "197.34.1.20", "EG", "curl/8.7.1" → "197.34.1.20 · Egypt · curl/8.7.1"
 */
function From({ access }: { access: VaultAccess }) {
	const locale = useLocale();
	const country = access.country === null ? null : countryName(access.country, locale);
	const parts = [access.ip, country].filter((part) => part !== null);
	return (
		<>
			<bdi dir="ltr" className="font-mono">
				{parts.join(" · ")}
			</bdi>
			<Client access={access} />
		</>
	);
}

/**
 * A country by name in the page's language, from its ISO code; the code itself when it names no
 * country (Cloudflare's XX for unknown, T1 for Tor).
 *   "EG", "en" → "Egypt";  "T1" → "T1"
 */
function countryName(code: string, locale: string): string {
	const named = safe(() => new Intl.DisplayNames([locale], { type: "region" }).of(code));
	if (named.errored()) return code;
	const name = named.unwrap();
	if (name === undefined) return code;
	return name;
}

/**
 * The client's user agent after a dot, cut with the rest of the line, with the whole of it and
 * the ray id on hover; nothing for a request that sent none.
 *   "curl/8.7.1" with ray 8f1c…-CAI → " · curl/8.7.1", on hover "curl/8.7.1 · 8f1c…-CAI"
 */
function Client({ access }: { access: VaultAccess }) {
	const { userAgent, ray } = access;
	if (userAgent === null) return null;
	const whole = [userAgent, ray].filter((part) => part !== null).join(" · ");
	return (
		<>
			{" · "}
			<Tooltip content={whole}>
				<bdi dir="ltr">{userAgent}</bdi>
			</Tooltip>
		</>
	);
}

/**
 * The links to the page before and after this one, each only where there is one, under the rows;
 * nothing on a first page with no more.
 */
function Paging({ filter, page, more }: { filter: VaultFilter; page: number; more: boolean }) {
	const t = useTranslations("admin.vault.log");
	if (page === 1 && !more) return null;
	return (
		<nav
			aria-label={t("pages")}
			className="flex items-center justify-between gap-4 border-t border-hairline px-6 py-2.5"
		>
			<PageLink filter={filter} page={page - 1} show={page > 1} label={t("previous")} />
			<PageLink filter={filter} page={page + 1} show={more} label={t("next")} />
		</nav>
	);
}

function PageLink({
	filter,
	page,
	show,
	label,
}: {
	filter: VaultFilter;
	page: number;
	show: boolean;
	label: string;
}) {
	if (!show) return <span />;
	return (
		<Link
			href={route("adminVaultLog", {}, { query: { ...queryOf(filter), page: String(page) } })}
			data-track="vault-log-page"
			className="flex h-7 items-center rounded-pill px-2.5 text-label-sm text-mute transition-colors hover:bg-hairline-soft hover:text-ink"
		>
			{label}
		</Link>
	);
}
