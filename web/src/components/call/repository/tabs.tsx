"use client";

import { cx } from "class-variance-authority";
import { X } from "lucide-react";
import { useTranslations } from "next-intl";

/** A path's last part, as a tab names its file: "src/limiter.ts" → "limiter.ts". */
function readName(path: string): string {
	return path.slice(path.lastIndexOf("/") + 1);
}

/**
 * The open files, as Zed's tabs, filling the height of the pane's header they sit in (pane.tsx):
 * each opens with a click, and closes with its own button.
 */
export function RepositoryTabs({
	tabs,
	active,
	open,
	close,
}: {
	tabs: readonly string[];
	active: string | null;
	open: (path: string) => void;
	close: (path: string) => void;
}) {
	return (
		<ul dir="ltr" className="flex min-w-0 self-stretch overflow-x-auto">
			{tabs.map((path) => (
				<Tab key={path} path={path} active={path === active} open={open} close={close} />
			))}
		</ul>
	);
}

/** One tab: its file's name, the whole path on hover, and its close button. */
function Tab({
	path,
	active,
	open,
	close,
}: {
	path: string;
	active: boolean;
	open: (path: string) => void;
	close: (path: string) => void;
}) {
	const t = useTranslations("call.repository");
	return (
		<li
			className={cx(
				"flex h-full shrink-0 items-center border-e-[0.5px] border-card-ring text-body-sm",
				active ? "bg-canvas text-ink" : "text-mute",
			)}
		>
			<button
				type="button"
				title={path}
				data-track="repository-tab"
				aria-current={active ? "true" : undefined}
				onClick={() => open(path)}
				className="h-full ps-3 pe-1"
			>
				{readName(path)}
			</button>
			<button
				type="button"
				data-track="repository-tab-close"
				aria-label={t("close", { name: readName(path) })}
				onClick={() => close(path)}
				className="me-1 rounded-sm p-0.5 hover:bg-ghost-hover"
			>
				<X className="size-3" aria-hidden />
			</button>
		</li>
	);
}
