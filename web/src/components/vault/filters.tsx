"use client";

import { route } from "@xhire/common";
import { VAULT_ACTIONS, type VaultFilter } from "@xhire/db/schemas";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";

import { Select } from "@/components/common/select";
import { queryOf } from "@/components/vault/query";

/** What the filter's "every action" option is, as a Select value. */
const EVERY = "all";

/**
 * The log's action filter, at the end of its bar of environment chips: one action or all.
 * Choosing one opens the first page of what it filters to, in the environment shown, from the URL
 * (/admin/vault/log?env=local&action=pull), so a view of the log can be shared or reloaded.
 */
export function ActionFilter({ filter }: { filter: VaultFilter }) {
	const t = useTranslations("admin.vault");
	const router = useRouter();
	const actions = [
		{ value: EVERY, label: t("log.allActions") },
		...VAULT_ACTIONS.map((action) => ({ value: action, label: t(`log.actions.${action}`) })),
	];

	/** Opens the first page of the log filtered to the action chosen. */
	function open(value: string | null) {
		const next = { ...filter, action: chosen(value) };
		router.push(route("adminVaultLog", {}, { query: queryOf(next) }));
	}

	return (
		<Select
			aria-label={t("log.action")}
			className="ms-auto w-48"
			value={selected(filter.action)}
			options={actions}
			onChange={open}
		/>
	);
}

/** The action as the Select shows it: null is every one. */
function selected(value: string | null): string {
	if (value === null) return EVERY;
	return value;
}

/** The option chosen, as one of the actions; every one (or none) is null. */
function chosen(value: string | null): VaultFilter["action"] {
	const found = VAULT_ACTIONS.find((action) => action === value);
	if (found === undefined) return null;
	return found;
}
