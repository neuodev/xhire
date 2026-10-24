import { route } from "@xhire/common";
import type { BlogToken } from "@xhire/db/schemas";
import { KeyRound } from "lucide-react";
import { useFormatter, useNow, useTranslations } from "next-intl";

import type { TeamMember } from "@/blog/authors";
import { ButtonLink } from "@/components/common/button";
import { Tooltip } from "@/components/common/tooltip";
import { CreateBlogToken, RevokeBlogToken } from "@/components/posts/token";
import { Panel } from "@/components/vault/entries";

/** The way to the publishing tokens, in the blog's navbar: a key, named by its tooltip. */
export function TokensLink() {
	const t = useTranslations("admin.blog.tokens");
	return (
		<Tooltip content={t("title")}>
			<ButtonLink
				href={route("adminBlogTokens")}
				variant="ghost"
				size="icon"
				track="open-blog-tokens"
				aria-label={t("title")}
			>
				<KeyRound className="size-4" aria-hidden />
			</ButtonLink>
		</Tooltip>
	);
}

/**
 * The blog's publishing tokens, as /admin/blog/tokens lists them, the newest first: each one's
 * name and start (never the token), who made it and when, when it last published, and the way to
 * revoke it; a revoked one says when it was. The way to make one heads the list.
 *   <BlogTokens tokens={tokens} team={team} />
 */
export function BlogTokens({ tokens, team }: { tokens: BlogToken[]; team: TeamMember[] }) {
	const t = useTranslations("admin.blog.tokens");
	return (
		<Panel title={t("title")} description={t("description")} action={<CreateBlogToken />}>
			<TokenList tokens={tokens} team={team} />
		</Panel>
	);
}

/** The tokens, one row each, or a line saying there are none yet. */
function TokenList({ tokens, team }: { tokens: BlogToken[]; team: TeamMember[] }) {
	const t = useTranslations("admin.blog.tokens");
	if (tokens.length === 0) return <p className="text-body-md text-body">{t("empty")}</p>;
	return (
		<ul className="flex flex-col">
			{tokens.map((token) => (
				<TokenRow key={token.id} token={token} team={team} />
			))}
		</ul>
	);
}

/** One token: its name and start, who made it and when, when it was last used, and its state. */
function TokenRow({ token, team }: { token: BlogToken; team: TeamMember[] }) {
	const t = useTranslations("admin.blog.tokens");
	const format = useFormatter();
	const now = useNow();
	const who = nameOf({ team, userId: token.createdBy, unknown: t("someone") });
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
					<Tooltip content={t("hintTitle")}>
						<code dir="ltr" className="shrink-0 font-mono text-body-sm text-mute">
							{token.hint}…
						</code>
					</Tooltip>
				</span>
				<span className="truncate text-body-sm text-mute">
					{t("made", { who, when: format.relativeTime(token.createdAt, now) })}
					{" · "}
					<Used token={token} />
				</span>
			</div>
			<TokenState token={token} />
		</li>
	);
}

/** When it last published, or that it never has. */
function Used({ token }: { token: BlogToken }) {
	const t = useTranslations("admin.blog.tokens");
	const format = useFormatter();
	const now = useNow();
	if (token.lastUsedAt === null) return t("unused");
	return t("used", { when: format.relativeTime(token.lastUsedAt, now) });
}

/** The way to revoke a live token; when a revoked one was. */
function TokenState({ token }: { token: BlogToken }) {
	const t = useTranslations("admin.blog.tokens");
	const format = useFormatter();
	const now = useNow();
	if (token.revokedAt === null) return <RevokeBlogToken token={token} />;
	return (
		<span className="shrink-0 text-body-sm text-mute">
			{t("revoked", { when: format.relativeTime(token.revokedAt, now) })}
		</span>
	);
}

/**
 * Who made a token, as the list names them: their name, else their email, else `unknown` (an
 * account deleted since).
 *   Sara Adel → "Sara Adel";  { name: null, email: "omar@xhire.net" } → "omar@xhire.net"
 */
function nameOf({
	team,
	userId,
	unknown,
}: {
	team: TeamMember[];
	userId: string;
	unknown: string;
}): string {
	const member = team.find(({ id }) => id === userId);
	if (member === undefined) return unknown;
	return member.name ?? member.email ?? unknown;
}
