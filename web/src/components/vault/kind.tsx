"use client";

import { VAULT_KINDS, type VaultKind } from "@xhire/db/schemas";
import { useTranslations } from "next-intl";

import { ChipGroup, ToggleChip } from "@/components/common/chip";
import { KIND_ICONS } from "@/components/vault/kinds";

/**
 * Secret or variable, as two property chips under a dialog's fields, each with its kind's icon,
 * the chosen one pressed. What the choice means is the dialog's note (kindHints).
 *   [⚿ Secret] [◇ Variable]
 */
export function KindChips({ kind, onKind }: { kind: VaultKind; onKind(kind: VaultKind): void }) {
	const t = useTranslations("admin.vault");
	return (
		<ChipGroup label={t("form.kind")}>
			{VAULT_KINDS.map((each) => (
				<ToggleChip
					key={each}
					label={t(`kinds.${each}`)}
					icon={KIND_ICONS[each]}
					pressed={each === kind}
					onPress={() => onKind(each)}
					track={`vault-kind-${each}`}
				/>
			))}
		</ChipGroup>
	);
}
