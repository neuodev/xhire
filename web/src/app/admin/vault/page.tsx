import { route, type UserId } from "@xhire/common";
import { VAULT_ENVS, type VaultEnv } from "@xhire/db/schemas";
import { ScrollText } from "lucide-react";
import { useTranslations } from "next-intl";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { z } from "zod";

import { requireManagement } from "@/auth/management";
import { ButtonLink } from "@/components/common/button";
import { Navbar } from "@/components/navbar";
import { Entries } from "@/components/vault/entries";
import { EnvTabs } from "@/components/vault/envs";
import { VaultSkeleton } from "@/components/vault/skeleton";
import { Tokens } from "@/components/vault/tokens";
import { Workspaces } from "@/components/vault/workspaces";
import { readVault } from "@/vault/read";

/**
 * What the vault page reads from its URL: the environment, production unless it names another,
 * and whether to open the dialog making a token for it, as ./start.sh links to when a checkout
 * has none.
 *   ?env=local → local;  nothing, or ?env=prod → production
 *   ?env=local&token=new → local, the new token's dialog open;  ?token=old → closed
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
 * Our vault, one environment at a time: its settings, secrets and variables, to add, change,
 * generate and remove, and the tokens that pull them. Every visit is logged as the member's view of
 * the environment; the access log is a link away.
 *
 * The title and the environments render at once; the environment's contents stream in behind a
 * skeleton, keyed by the environment, so picking another shows the switch the moment it is clicked.
 */
export default async function VaultPage({
	searchParams,
}: {
	searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
	const userId = await requireManagement();
	const t = await getTranslations("admin.vault");
	const { env, token } = SearchSchema.parse(await searchParams);

	return (
		<>
			<Navbar crumbs={[{ label: t("title") }]}>
				<ButtonLink href={route("adminVaultLog")} variant="secondary" track="open-vault-log">
					<ScrollText className="size-4" aria-hidden />
					{t("log.title")}
				</ButtonLink>
			</Navbar>
			<section className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-8 py-8">
				<header className="flex flex-wrap items-center justify-between gap-4">
					<h1 className="text-heading-lg text-ink">{t("title")}</h1>
					<EnvTabs env={env} />
				</header>
				<Suspense key={env} fallback={<VaultSkeleton />}>
					<Contents env={env} userId={userId} newToken={token} />
				</Suspense>
			</section>
		</>
	);
}

/**
 * The environment's settings and tokens, as the admin views them, with the new token's dialog open
 * when the URL asks for it; without VAULT_KEY, what to set.
 */
async function Contents({
	env,
	userId,
	newToken,
}: {
	env: VaultEnv;
	userId: UserId;
	newToken: boolean;
}) {
	const vault = await readVault({ env, userId });
	if (vault === null) return <NoKey />;
	return (
		<>
			<Entries
				env={env}
				entries={vault.entries}
				workspaces={vault.workspaces}
				people={vault.people}
			/>
			<Workspaces workspaces={vault.workspaces} />
			<Tokens env={env} tokens={vault.tokens} people={vault.people} newToken={newToken} />
		</>
	);
}

function NoKey() {
	const t = useTranslations("admin.vault");
	return (
		<p className="rounded-md border border-warning bg-canvas-elevated p-6 text-body-md text-ink">
			{t("noKey")}
		</p>
	);
}
