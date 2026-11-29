import type { VaultEnv, VaultToken } from "@xhire/db/schemas";
import { KeyRound } from "lucide-react";
import { useFormatter, useNow, useTranslations } from "next-intl";

import { Empty } from "@/components/common/empty";
import {
	ListRows,
	ListSummary,
	RowActions,
	RowDate,
	RowText,
	rowVariants,
} from "@/components/common/list";
import { Tooltip } from "@/components/common/tooltip";
import { EmptyTokens } from "@/components/posts/tokens";
import { By } from "@/components/vault/by";
import { nameOf } from "@/components/vault/people";
import { CreateToken, RevokeToken } from "@/components/vault/token";
import type { PersonByUser } from "@/vault/read";

/**
 * The vault's tokens in /admin/vault/tokens, as a Linear list across the page: one dense row per
 * token, the newest first, how many there are and what they do being in the navbar (TokensSummary);
 * until there is one, the page introduces them instead, with the way to make the first.
 *
 *   ⚿  Ahmed's laptop  xv_hskyETUo…  Pulls Production and Local · never used       ⊘  (A)  20 Oct
 *   ⚿  CI  xv_9dKe31Vm…  Pulls Production · Revoked 3 days ago                        (S)   2 Oct
 */
export function TokenList({
	tokens,
	people,
	env,
}: {
	tokens: VaultToken[];
	people: PersonByUser;
	/** The environment the new token's dialog starts with picked, when the link names one. */
	env: VaultEnv | null;
}) {
	if (tokens.length === 0) return <NoTokens env={env} />;
	return (
		<section className="flex flex-col">
			<ListRows>
				{tokens.map((token) => (
					<TokenRow key={token.id} token={token} people={people} />
				))}
			</ListRows>
		</section>
	);
}

/** How many tokens there are and what they do, for the navbar; nothing before the first token. */
export function TokensSummary({ tokens }: { tokens: VaultToken[] }) {
	const t = useTranslations("admin.vault.tokens");
	if (tokens.length === 0) return null;
	return <ListSummary count={t("count", { count: tokens.length })} detail={t("description")} />;
}

/**
 * The page while there is no token, as the blog's tokens page is: what tokens are for, and the
 * way to make the first. Its dialog never opens with the page: the navbar's does, for ?token=new.
 */
function NoTokens({ env }: { env: VaultEnv | null }) {
	const t = useTranslations("admin.vault.tokens");
	return (
		<Empty
			picture={<EmptyTokens />}
			title={t("title")}
			intro={t("description")}
			action={<CreateToken env={env} startOpen={false} />}
		/>
	);
}

/**
 * One token, as one dense line, as xsocial lists its leads: its key; its name and start (never the
 * token), then the environments it pulls and when it last pulled, or was revoked, in grey; on
 * hover, the way to revoke a live one; who made it; and the day they did.
 */
function TokenRow({ token, people }: { token: VaultToken; people: PersonByUser }) {
	const t = useTranslations("admin.vault");
	const format = useFormatter();
	const now = useNow();
	const who = nameOf({ people, userId: token.createdBy, unknown: t("someone") });
	const made = t("tokens.made", { who, when: format.relativeTime(token.createdAt, now) });
	return (
		<li className={rowVariants({ muted: token.revokedAt !== null })}>
			<KeyRound className="size-4 shrink-0 text-mute" aria-hidden />
			<RowText name={<TokenName token={token} />}>
				<Envs token={token} />
				{" · "}
				<TokenState token={token} />
			</RowText>
			<RowActions>
				<Revoke token={token} />
			</RowActions>
			<By people={people} userId={token.createdBy} label={made} />
			<RowDate at={token.createdAt} />
		</li>
	);
}

/** The token's name, then its start in faint mono, the whole of which was shown once. */
function TokenName({ token }: { token: VaultToken }) {
	const t = useTranslations("admin.vault.tokens");
	return (
		<span className="flex max-w-[45%] shrink-0 items-center gap-2">
			<span dir="auto" className="truncate text-body-md text-ink">
				<bdi>{token.name}</bdi>
			</span>
			<Tooltip content={t("hintTitle")}>
				<code dir="ltr" className="shrink-0 font-mono text-body-sm text-faint">
					{token.hint}…
				</code>
			</Tooltip>
		</span>
	);
}

/** The way to revoke a live token; none for one revoked already. */
function Revoke({ token }: { token: VaultToken }) {
	if (token.revokedAt !== null) return null;
	return <RevokeToken token={token} />;
}

/**
 * The environments it pulls, by name, in the page's language:
 *   ["production", "local"] → "Production and Local"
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

/** When a live token last pulled, or that it never has; when a revoked one was revoked. */
function TokenState({ token }: { token: VaultToken }) {
	const t = useTranslations("admin.vault.tokens");
	const format = useFormatter();
	const now = useNow();
	if (token.revokedAt === null) return <Used token={token} />;
	return t("revoked", { when: format.relativeTime(token.revokedAt, now) });
}
