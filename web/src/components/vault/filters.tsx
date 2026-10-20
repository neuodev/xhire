"use client";

import { route } from "@xhire/common";
import { VAULT_ACTIONS, VAULT_ENVS, type VaultFilter } from "@xhire/db/schemas";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";

import { Select } from "@/components/common/select";
import { queryOf } from "@/components/vault/query";

/** What a filter's "every one" option is, as a Select value: no environment, no action. */
const EVERY = "all";

/**
 * The log's filters: one environment or all, one action or all. Choosing one opens the first page
 * of what it filters to, from the URL (/admin/vault/log?env=local&action=pull), so a view of the
 * log can be shared or reloaded.
 */
export function LogFilters({ filter }: { filter: VaultFilter }) {
	const t = useTranslations("admin.vault");
	const router = useRouter();
	const envs = [
		{ value: EVERY, label: t("log.allEnvs") },
		...VAULT_ENVS.map((env) => ({ value: env, label: t(`envs.${env}`) })),
	];
	const actions = [
		{ value: EVERY, label: t("log.allActions") },
		...VAULT_ACTIONS.map((action) => ({ value: action, label: t(`log.actions.${action}`) })),
	];

	function open(next: VaultFilter) {
		router.push(route("adminVaultLog", {}, { query: queryOf(next) }));
	}

	return (
		<div className="flex flex-wrap items-center gap-2">
			<Select
				aria-label={t("envs.label")}
				className="w-48"
				value={selected(filter.env)}
				options={envs}
				onChange={(value) => open({ ...filter, env: chosen(VAULT_ENVS, value) })}
			/>
			<Select
				aria-label={t("log.action")}
				className="w-48"
				value={selected(filter.action)}
				options={actions}
				onChange={(value) => open({ ...filter, action: chosen(VAULT_ACTIONS, value) })}
			/>
		</div>
	);
}

/** A filter's value as its Select shows it: null is every one. */
function selected(value: string | null): string {
	if (value === null) return EVERY;
	return value;
}

/** The option chosen, as one of the filter's values; every one (or none) is null. */
function chosen<T extends string>(options: readonly T[], value: string | null): T | null {
	const found = options.find((option) => option === value);
	if (found === undefined) return null;
	return found;
}
