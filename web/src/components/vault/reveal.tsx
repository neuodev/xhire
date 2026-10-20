"use client";

import { Check, Copy, TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/common/button";
import { useCopy } from "@/hooks/copy";

/**
 * A value shown this once, a generated secret or a new token: a warning that it will not be
 * shown again, the value to select or copy, and the button copying it. It lives only in this
 * dialog's state: closing it drops the value, and session replays mask it as all text.
 */
export function OneTime({ value, track }: { value: string; track: string }) {
	const t = useTranslations("admin.vault");
	const { copied, copy } = useCopy();
	return (
		<div className="flex flex-col gap-3">
			<p className="flex items-start gap-2 rounded-sm border border-warning px-3 py-2 text-body-sm text-ink">
				<TriangleAlert className="mt-px size-4 shrink-0 text-warning" aria-hidden />
				{t("once")}
			</p>
			<code
				dir="ltr"
				className="select-all break-all rounded-sm border border-hairline bg-canvas px-3 py-2.5 font-mono text-body-md text-ink"
			>
				{value}
			</code>
			<Button className="w-full" track={track} onClick={() => copy(value)}>
				<CopyIcon copied={copied} />
				{t(copied ? "copied" : "copy")}
			</Button>
		</div>
	);
}

function CopyIcon({ copied }: { copied: boolean }) {
	if (copied) return <Check className="size-4" aria-hidden />;
	return <Copy className="size-4" aria-hidden />;
}
