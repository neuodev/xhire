import type { VaultEnv, VaultToken } from "@xhire/db/schemas";
import { useFormatter, useNow, useTranslations } from "next-intl";

import { Tooltip } from "@/components/common/tooltip";
import { Panel } from "@/components/vault/entries";
import { nameOf } from "@/components/vault/people";
import { CreateToken, RevokeToken } from "@/components/vault/token";
import type { People } from "@/vault/read";

/**
 * The tokens that pull the environment, alone or with others, the newest first: each one's name
 * and start (never the token), the environments it pulls, who made it and when, when it last
 * pulled, and the way to revoke it; a revoked one says when it was. The way to make one heads the
 * list, its dialog already open when `newToken` is set.
 */
export function Tokens({
	env,
	tokens,
	people,
	newToken,
}: {
	env: VaultEnv;
	tokens: VaultToken[];
	people: People;
	/** Whether the page opens with the new token's dialog open (/admin/vault?token=new). */
	newToken: boolean;
}) {
	const t = useTranslations("admin.vault.tokens");
	const place = useTranslations("admin.vault.envs")(env);
	return (
		<Panel
			title={t("title")}
			description={t("description", { env: place })}
			action={<CreateToken env={env} startOpen={newToken} />}
		>
			<TokenList tokens={tokens} people={people} />
		</Panel>
	);
}

function TokenList({ tokens, people }: { tokens: VaultToken[]; people: People }) {
	const t = useTranslations("admin.vault.tokens");
	if (tokens.length === 0) return <p className="text-body-md text-body">{t("empty")}</p>;
	return (
		<ul className="flex flex-col">
			{tokens.map((token) => (
				<TokenRow key={token.id} token={token} people={people} />
			))}
		</ul>
	);
}

function TokenRow({ token, people }: { token: VaultToken; people: People }) {
	const t = useTranslations("admin.vault");
	const format = useFormatter();
	const now = useNow();
	const who = nameOf({ people, userId: token.createdBy, unknown: t("someone") });
	return (
		<li
			data-revoked={token.revokedAt !== null}
			className="flex items-center gap-4 border-b border-hairline py-3 last:border-b-0 data-[revoked=true]:opacity-60"
		>
			<div className="flex min-w-0 flex-1 flex-col gap-1">
				<span className="flex min-w-0 items-center gap-2">
					<Tooltip content={token.name}>
						<span dir="auto" className="truncate text-label-sm text-ink">
							{token.name}
						</span>
					</Tooltip>
					<Tooltip content={t("tokens.hintTitle")}>
						<code dir="ltr" className="shrink-0 font-mono text-body-sm text-mute">
							{token.hint}…
						</code>
					</Tooltip>
				</span>
				<span className="truncate text-body-sm text-mute">
					<Envs token={token} />
					{" · "}
					{t("tokens.made", { who, when: format.relativeTime(token.createdAt, now) })}
					{" · "}
					<Used token={token} />
				</span>
			</div>
			<TokenState token={token} />
		</li>
	);
}

/**
 * The environments it pulls, by name, in the page's language:
 *   ["production", "local"] → "Pulls Production and Local"
 */
function Envs({ token }: { token: VaultToken }) {
	const t = useTranslations("admin.vault");
	const format = useFormatter();
	const names = token.envs.map((env) => t(`envs.${env}`));
	return t("tokens.pulls", { envs: format.list(names) });
}

/** When it last pulled, or that it never has. */
function Used({ token }: { token: VaultToken }) {
	const t = useTranslations("admin.vault.tokens");
	const format = useFormatter();
	const now = useNow();
	if (token.lastUsedAt === null) return t("unused");
	return t("used", { when: format.relativeTime(token.lastUsedAt, now) });
}

/** The way to revoke a live token; when a revoked one was. */
function TokenState({ token }: { token: VaultToken }) {
	const t = useTranslations("admin.vault.tokens");
	const format = useFormatter();
	const now = useNow();
	if (token.revokedAt === null) return <RevokeToken token={token} />;
	return (
		<span className="shrink-0 text-body-sm text-mute">
			{t("revoked", { when: format.relativeTime(token.revokedAt, now) })}
		</span>
	);
}
