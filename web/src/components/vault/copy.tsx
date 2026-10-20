"use client";

import { Check, Copy } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/common/button";
import { useCopy } from "@/hooks/copy";

/** Copies a variable's value, a check mark saying so for a moment after. */
export function CopyValue({ name, value }: { name: string; value: string }) {
	const t = useTranslations("admin.vault");
	const { copied, copy } = useCopy();
	const label = t(copied ? "copied" : "copyValue", { name });
	return (
		<Button
			variant="ghost"
			size="icon"
			track="copy-vault-value"
			aria-label={label}
			title={label}
			onClick={() => copy(value)}
			className="size-7 shrink-0"
		>
			<CopyIcon copied={copied} />
		</Button>
	);
}

function CopyIcon({ copied }: { copied: boolean }) {
	if (copied) return <Check className="size-3.5" aria-hidden />;
	return <Copy className="size-3.5" aria-hidden />;
}
