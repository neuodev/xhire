"use client";

import { safePromise } from "@xhire/common";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

/**
 * An address shown as text that copies itself: a click puts it on the clipboard and a toast
 * says so ("Email copied."). It is not a mailto link, which would open a mail app the visitor
 * may not use. It reads left to right in Arabic too, and looks like the footer's links.
 */
export function Email({ address }: { address: string }) {
	const t = useTranslations("footer");

	/** Copies the address; the toast only shows once the clipboard has it. */
	async function copy() {
		const result = await safePromise(navigator.clipboard.writeText(address));
		if (result.succeeded()) toast.success(t("copied"));
	}

	return (
		<button
			type="button"
			dir="ltr"
			title={t("copy")}
			data-track="copy-support-email"
			onClick={copy}
			className="w-fit cursor-pointer text-body-md text-body hover:text-ink focus-visible:outline-2 focus-visible:outline-link"
		>
			{address}
		</button>
	);
}
