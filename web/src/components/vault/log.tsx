import { route, safe } from "@xhire/common";
import type { VaultAccess, VaultFilter } from "@xhire/db/schemas";
import Link from "next/link";
import { useFormatter, useLocale, useTranslations } from "next-intl";

import { Tooltip } from "@/components/common/tooltip";
import { nameOf } from "@/components/vault/people";
import { queryOf } from "@/components/vault/query";
import type { LogPage } from "@/vault/read";

/**
 * The vault's access log, the newest first: when, who (an admin, or a token by its name and
 * start), what they did and to which setting in which environment, from which IP and country,
 * and with what client, with the request's ray id to find it in Cloudflare's logs. Then the way
 * to the pages around this one.
 */
export function AccessLog({
	log,
	filter,
	page,
}: {
	log: LogPage;
	filter: VaultFilter;
	page: number;
}) {
	const t = useTranslations("admin.vault.log");
	if (log.accesses.length === 0) return <p className="text-body-md text-body">{t("empty")}</p>;
	return (
		<div className="flex flex-col gap-4">
			<div className="overflow-x-auto rounded-md border border-hairline bg-canvas-elevated">
				<table className="w-full text-start text-body-md">
					<thead className="border-b border-hairline text-body-sm text-mute">
						<tr>
							<Heading>{t("time")}</Heading>
							<Heading>{t("who")}</Heading>
							<Heading>{t("action")}</Heading>
							<Heading>{t("from")}</Heading>
							<Heading>{t("client")}</Heading>
						</tr>
					</thead>
					<tbody>
						{log.accesses.map((access) => (
							<AccessRow key={access.id} access={access} log={log} />
						))}
					</tbody>
				</table>
			</div>
			<Paging filter={filter} page={page} more={log.more} />
		</div>
	);
}

function Heading({ children }: { children: string }) {
	return <th className="px-4 py-2.5 text-start font-medium">{children}</th>;
}

function AccessRow({ access, log }: { access: VaultAccess; log: LogPage }) {
	const format = useFormatter();
	return (
		<tr
			data-denied={access.action === "deny"}
			className="border-b border-hairline align-top last:border-b-0 data-[denied=true]:bg-hairline-soft"
		>
			<td className="whitespace-nowrap px-4 py-3 text-body-sm text-body">
				<time dateTime={new Date(access.createdAt).toISOString()}>
					{format.dateTime(access.createdAt, { dateStyle: "medium", timeStyle: "medium" })}
				</time>
			</td>
			<td className="px-4 py-3">
				<Who access={access} log={log} />
			</td>
			<td className="px-4 py-3">
				<What access={access} />
			</td>
			<td className="px-4 py-3">
				<From access={access} />
			</td>
			<td className="max-w-64 px-4 py-3">
				<Client access={access} />
			</td>
		</tr>
	);
}

/** The admin by name; or the token by its name and start; or, refused, an unknown token. */
function Who({ access, log }: { access: VaultAccess; log: LogPage }) {
	const t = useTranslations("admin.vault");
	if (access.userId !== null)
		return (
			<span dir="auto" className="text-ink">
				{nameOf({ people: log.people, userId: access.userId, unknown: t("someone") })}
			</span>
		);
	const token = access.tokenId === null ? undefined : log.tokens[access.tokenId];
	if (token === undefined) return <span className="text-mute">{t("log.unknownToken")}</span>;
	return (
		<span className="flex flex-col gap-0.5">
			<span dir="auto" className="text-ink">
				{t("log.token", { name: token.name })}
			</span>
			<code dir="ltr" className="text-start font-mono text-body-sm text-mute">
				{token.hint}…
			</code>
		</span>
	);
}

/** What was done, then to which setting, in which environment. */
function What({ access }: { access: VaultAccess }) {
	const t = useTranslations("admin.vault");
	return (
		<span className="flex flex-col gap-0.5">
			<span
				data-denied={access.action === "deny"}
				className="text-ink data-[denied=true]:text-error"
			>
				{t(`log.actions.${access.action}`)}
			</span>
			<Target access={access} />
		</span>
	);
}

/**
 * What the access touched, each part when it has one: the setting's name, its environment, and
 * the workspace (the one a pull asked for, or one an admin added or removed).
 *   pull of LIVEKIT_URL for agents → "LIVEKIT_URL  Local  agents"
 */
function Target({ access }: { access: VaultAccess }) {
	return (
		<span className="flex flex-wrap items-center gap-x-1.5 text-body-sm text-mute">
			<Code text={access.name} />
			<Place env={access.env} />
			<Code text={access.workspace} />
		</span>
	);
}

function Code({ text }: { text: string | null }) {
	if (text === null) return null;
	return (
		<code dir="ltr" className="font-mono text-body">
			{text}
		</code>
	);
}

function Place({ env }: { env: VaultAccess["env"] }) {
	const t = useTranslations("admin.vault.envs");
	if (env === null) return null;
	return <span>{t(env)}</span>;
}

/** The IP, then its country by name. */
function From({ access }: { access: VaultAccess }) {
	return (
		<span className="flex flex-col gap-0.5">
			<code dir="ltr" className="text-start font-mono text-body-sm text-ink">
				{access.ip}
			</code>
			<Country code={access.country} />
		</span>
	);
}

function Country({ code }: { code: string | null }) {
	const locale = useLocale();
	if (code === null) return null;
	return <span className="text-body-sm text-mute">{countryName(code, locale)}</span>;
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

/** The client's user agent, cut to fit with the whole of it on hover, and the ray id. */
function Client({ access }: { access: VaultAccess }) {
	return (
		<span className="flex flex-col gap-0.5">
			<UserAgent value={access.userAgent} />
			<Ray value={access.ray} />
		</span>
	);
}

function UserAgent({ value }: { value: string | null }) {
	if (value === null) return null;
	return (
		<Tooltip content={value}>
			<span dir="ltr" className="truncate text-start text-body-sm text-body">
				{value}
			</span>
		</Tooltip>
	);
}

function Ray({ value }: { value: string | null }) {
	if (value === null) return null;
	return (
		<code dir="ltr" className="truncate text-start font-mono text-body-sm text-mute">
			{value}
		</code>
	);
}

/** The links to the page before and after this one, each only where there is one. */
function Paging({ filter, page, more }: { filter: VaultFilter; page: number; more: boolean }) {
	const t = useTranslations("admin.vault.log");
	return (
		<nav aria-label={t("pages")} className="flex items-center justify-between gap-4">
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
			className="rounded-sm border border-hairline bg-canvas-elevated px-2 py-1 text-body-md text-ink hover:bg-hairline-soft"
		>
			{label}
		</Link>
	);
}
