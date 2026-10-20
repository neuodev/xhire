"use client";

import { route } from "@xhire/common";
import { VAULT_ENVS, type VaultEnv } from "@xhire/db/schemas";
import Link, { useLinkStatus } from "next/link";
import { useTranslations } from "next-intl";

/**
 * The vault's environments as DESIGN.md's category pills, the one shown pressed: each links to
 * its own page (/admin/vault?env=staging), so an environment can be shared or reloaded. A pill
 * looks pressed the moment it is clicked, while its environment loads, and the current one lets
 * go at the same moment (group-has-data-pending), so only one is ever pressed.
 */
export function EnvTabs({ env }: { env: VaultEnv }) {
	const t = useTranslations("admin.vault.envs");
	return (
		<nav aria-label={t("label")} className="group/envs flex flex-wrap items-center gap-2">
			{VAULT_ENVS.map((each) => (
				<EnvTab key={each} env={each} current={each === env} />
			))}
		</nav>
	);
}

function EnvTab({ env, current }: { env: VaultEnv; current: boolean }) {
	const t = useTranslations("admin.vault.envs");
	return (
		<Link
			href={route("adminVault", {}, { query: { env } })}
			aria-current={current ? "page" : undefined}
			data-track="vault-env"
			className="flex h-8 items-center rounded-full border border-hairline bg-canvas-elevated px-4 text-button-md text-body transition-colors hover:text-ink has-data-pending:border-ink has-data-pending:bg-primary has-data-pending:text-on-primary aria-[current=page]:border-ink aria-[current=page]:bg-primary aria-[current=page]:text-on-primary group-has-data-pending/envs:aria-[current=page]:border-hairline group-has-data-pending/envs:aria-[current=page]:bg-canvas-elevated group-has-data-pending/envs:aria-[current=page]:text-body"
		>
			{t(env)}
			<Pending />
		</Link>
	);
}

/**
 * Inside a pill, whether its navigation is under way: an empty marker the pill's style reads
 * (has-data-pending) to look pressed already. Next's useLinkStatus answers only inside a Link.
 */
function Pending() {
	const { pending } = useLinkStatus();
	if (!pending) return null;
	return <span data-pending hidden />;
}
