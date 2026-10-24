"use client";

import { useTranslations } from "next-intl";

import { VAULT_ERRORS } from "@/components/vault/schema";

/**
 * A field's error, from its schema, as its message in the page's language; undefined for none, or
 * for one that is not the vault's.
 *   "nameFormat" → "Use capital letters, digits and underscores, starting with a letter."
 */
export function useErrorMessage() {
	const t = useTranslations("admin.vault.errors");
	return (message: string | undefined) => {
		const key = VAULT_ERRORS.find((error) => error === message);
		if (key === undefined) return undefined;
		return t(key);
	};
}
