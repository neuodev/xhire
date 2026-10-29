"use client";

import { useTranslations } from "next-intl";
import { type ReactNode, useEffect, useRef } from "react";

import type { Pages } from "@/hooks/pages";
import { useVisible } from "@/hooks/visible";

/**
 * The end of a list read a page at a time (usePages): while more is to come, the shape of the
 * next rows (`children`, a skeleton of the list's own rows), which asks for the next page as it
 * scrolls into view, and again while it stays in view after a page came (a page too short to
 * fill the screen). Once a page could not be read, a line saying so, which tries again when
 * pressed. Nothing once the last page has come, or before the first is asked for. Put it after
 * the rows, inside what scrolls.
 *
 *   <ul>{rows}</ul>
 *   <MoreRows pages={sessions}><Skeleton className="h-8 w-full" /></MoreRows>
 */
export function MoreRows<T>({ pages, children }: { pages: Pages<T>; children: ReactNode }) {
	if (!pages.more || pages.status === "idle") return null;
	if (pages.status === "failed") return <MoreFailed onRetry={pages.loadMore} />;
	return <MoreSkeleton onSeen={pages.loadMore}>{children}</MoreSkeleton>;
}

/**
 * The next rows' shape, which asks for them each time it is in view and the list is not already
 * reading (onSeen); screen readers hear that more is loading.
 */
function MoreSkeleton({ onSeen, children }: { onSeen(): void; children: ReactNode }) {
	const t = useTranslations("pages");
	const end = useRef<HTMLDivElement>(null);
	const seen = useVisible(end);
	/**
	 * In view, it asks again after each page: onSeen is the list's loadMore of the latest render,
	 * which knows the newest cursor and does nothing while a page is on its way.
	 */
	useEffect(() => {
		if (seen) onSeen();
	}, [seen, onSeen]);
	return (
		<div ref={end} role="status" className="flex flex-col gap-1">
			<span className="sr-only">{t("loading")}</span>
			{children}
		</div>
	);
}

/** Why the list stopped, in grey, and the way to try the next page again. */
function MoreFailed({ onRetry }: { onRetry(): void }) {
	const t = useTranslations("pages");
	return (
		<button
			type="button"
			data-track="retry-next-page"
			onClick={onRetry}
			className="w-full cursor-pointer rounded-sm px-2 py-2 text-start text-body-sm text-mute hover:text-ink focus-visible:outline-2 focus-visible:outline-link"
		>
			{t("failed")}
		</button>
	);
}
