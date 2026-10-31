"use client";

import { Copy, CopyCheck } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/common/button";
import { Tooltip } from "@/components/common/tooltip";
import { useCopy } from "@/hooks/copy";

/** Copies a code block's code, its icon a copy with a check for a moment after. */
export function CopyCode({ code }: { code: string }) {
	const t = useTranslations("editor");
	const { copied, copy } = useCopy();
	const label = t(copied ? "copied" : "copy");
	return (
		<Tooltip content={label}>
			<Button
				variant="ghost"
				size="icon"
				track="copy-code"
				aria-label={label}
				onClick={() => copy(code)}
				className="shrink-0"
			>
				<CopyIcon copied={copied} />
			</Button>
		</Tooltip>
	);
}

/** The button's icon: a copy with a check for a moment after copying, the copy icon otherwise. */
function CopyIcon({ copied }: { copied: boolean }) {
	if (copied) return <CopyCheck className="size-3.5" aria-hidden />;
	return <Copy className="size-3.5" aria-hidden />;
}
