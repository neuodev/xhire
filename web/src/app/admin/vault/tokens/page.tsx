import { route } from "@xhire/common";
import { VAULT_ENVS } from "@xhire/db/schemas";
import { getTranslations } from "next-intl/server";
import { z } from "zod";

import { requireManagement } from "@/auth/management";
import { Navbar } from "@/components/navbar";
import { CreateToken } from "@/components/vault/token";
import { TokenList, TokensSummary } from "@/components/vault/tokens";
import { readTokens } from "@/vault/read";

/**
 * What the tokens page reads from its URL: whether to open the dialog making a token, as
 * ./start.sh links to when a checkout has none, and the environment it starts with picked.
 *   ?env=local&token=new → the dialog open, Local picked
 *   ?token=new → open, nothing picked;  nothing, ?env=prod, ?token=old → closed, nothing picked
 */
const SearchSchema = z.object({
	/** The environment the dialog starts with picked; null for none, or one that is not ours. */
	env: z.enum(VAULT_ENVS).nullable().catch(null).default(null),
	/** Whether the dialog opens at once: only ?token=new does. */
	token: z
		.literal("new")
		.optional()
		.catch(undefined)
		.transform((token) => token === "new"),
});

/**
 * The vault's tokens, under the vault in the sidebar, with the way to make one in the navbar: the
 * keys that pull its settings, each from one environment or several, as ./start.sh pulls local's
 * and a release production's, listed across the page as Linear lists. Read on every visit; no
 * value is read, so nothing is logged.
 */
export default async function VaultTokensPage({
	searchParams,
}: {
	/** The page's query: ?env=local&token=new (SearchSchema). */
	searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
	await requireManagement();
	const t = await getTranslations("admin.vault");
	/** Whether to open the dialog, and with what picked; then every token and who made each. */
	const { env, token } = SearchSchema.parse(await searchParams);
	const { tokens, people } = await readTokens();

	return (
		<div className="flex min-h-full shrink-0 flex-col">
			<Navbar
				crumbs={[{ label: t("title"), href: route("adminVault") }, { label: t("tokens.title") }]}
			>
				<TokensSummary tokens={tokens} />
				<CreateToken env={env} startOpen={token} size="sm" />
			</Navbar>
			<TokenList tokens={tokens} people={people} env={env} />
		</div>
	);
}
