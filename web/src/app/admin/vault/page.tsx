import { route } from "@xhire/common";
import { VAULT_ENVS } from "@xhire/db/schemas";
import { redirect } from "next/navigation";
import { useTranslations } from "next-intl";
import { getTranslations } from "next-intl/server";
import { z } from "zod";

import { requireManagement } from "@/auth/management";
import { ListNone } from "@/components/common/list";
import { Navbar } from "@/components/navbar";
import { AddEntry } from "@/components/vault/add";
import { EntriesSummary, EntryList } from "@/components/vault/entries";
import { ImportEntries } from "@/components/vault/importer";
import { readVault } from "@/vault/read";

/**
 * What the vault page reads from its URL: the environment, production unless it names another,
 * and whether it was sent to make a token, as ./start.sh's link from before tokens had a page of
 * their own (/admin/vault?env=local&token=new) still is.
 *   ?env=local → local;  nothing, or ?env=prod → production
 *   ?env=local&token=new → the tokens page, the new token's dialog open for local
 */
const SearchSchema = z.object({
	env: z.enum(VAULT_ENVS).catch("production").default("production"),
	token: z
		.literal("new")
		.optional()
		.catch(undefined)
		.transform((token) => token === "new"),
});

/**
 * Our vault, one environment at a time: its settings, secrets and variables, as a Linear list
 * across the page, to add, import, change and remove; its tokens, workspaces and access log are
 * pages of their own, under it in the sidebar. Every visit is logged as the member's view of the
 * environment.
 *
 * The first visit loads behind the page's skeleton (loading.tsx). Picking another environment
 * loads it in a transition (EntryList), so the page stays as it is and only the list under the
 * chips shows its skeleton until the environment's settings arrive.
 */
export default async function VaultPage({
	searchParams,
}: {
	searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
	const userId = await requireManagement();
	const { env, token } = SearchSchema.parse(await searchParams);
	if (token) redirect(route("adminVaultTokens", {}, { query: { env, token: "new" } }));

	const t = await getTranslations("admin.vault");
	const vault = await readVault({ env, userId });
	if (vault === null) return <NoKey />;

	return (
		<div className="flex min-h-full shrink-0 flex-col">
			<Navbar crumbs={[{ label: t("title") }]}>
				<EntriesSummary env={env} count={vault.entries.length} />
				<ImportEntries env={env} entries={vault.entries} workspaces={vault.workspaces} />
				<AddEntry env={env} workspaces={vault.workspaces} />
			</Navbar>
			<EntryList
				env={env}
				entries={vault.entries}
				workspaces={vault.workspaces}
				people={vault.people}
			/>
		</div>
	);
}

/** The vault without its key: the navbar, and what to set. */
function NoKey() {
	const t = useTranslations("admin.vault");
	return (
		<div className="flex min-h-full shrink-0 flex-col">
			<Navbar crumbs={[{ label: t("title") }]} />
			<ListNone text={t("noKey")} />
		</div>
	);
}
