"use client";

import { safePromise } from "@xhire/common";
import { useEffect, useState } from "react";

/**
 * Copies text to the clipboard, and says so for a moment after: `copied` is true for two
 * seconds, long enough for a check mark to replace the copy icon.
 */
export function useCopy(): { copied: boolean; copy(text: string): Promise<void> } {
	const [copied, setCopied] = useState(false);

	useEffect(() => {
		if (!copied) return;
		const timer = setTimeout(() => setCopied(false), 2000);
		return () => clearTimeout(timer);
	}, [copied]);

	async function copy(text: string) {
		const result = await safePromise(navigator.clipboard.writeText(text));
		if (result.succeeded()) setCopied(true);
	}

	return { copied, copy };
}
