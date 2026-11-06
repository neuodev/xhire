import { cx } from "class-variance-authority";
import type { LucideIcon } from "lucide-react";
import { type ReactNode, useId } from "react";

/**
 * One of the technical interview's panes, as Zed lays them out: a surface under a 32px header
 * naming it, its `actions` at the header's end. A pane of `tabs` (the repository's open files)
 * shows them in its header instead of its name, as Zed's editor does, so the tabs take no row of
 * their own; its name is then for screen readers alone.
 */
export function Pane({
	label,
	icon,
	tabs,
	actions,
	className,
	children,
}: {
	label: string;
	icon: LucideIcon;
	tabs?: ReactNode;
	actions?: ReactNode;
	className: string;
	children: ReactNode;
}) {
	const heading = useId();
	const direction = readHeaderDirection(tabs);
	return (
		<section
			aria-labelledby={heading}
			className={cx(
				"flex flex-col overflow-hidden rounded-lg border border-hairline bg-canvas-elevated",
				className,
			)}
		>
			<header
				dir={direction}
				className="flex h-8 shrink-0 items-center gap-2 border-b border-hairline pe-1"
			>
				<Title id={heading} label={label} icon={icon} tabs={tabs} />
				<div className="ms-auto flex shrink-0 items-center gap-1">{actions}</div>
			</header>
			{children}
		</section>
	);
}

/**
 * The header's direction: left to right with tabs, as the files they name and the code under them
 * read, so the tabs start on the left and the actions end on the right in Arabic too; the page's
 * otherwise.
 */
function readHeaderDirection(tabs: ReactNode): "ltr" | undefined {
	if (tabs === undefined) return undefined;
	return "ltr";
}

/** The header's start: the pane's icon and name, or its tabs with the name for screen readers. */
function Title({
	id,
	label,
	icon: Icon,
	tabs,
}: {
	id: string;
	label: string;
	icon: LucideIcon;
	tabs: ReactNode;
}) {
	if (tabs !== undefined)
		return (
			<>
				<h2 id={id} className="sr-only">
					{label}
				</h2>
				{tabs}
			</>
		);
	return (
		<div className="flex min-w-0 items-center gap-2 ps-3">
			<Icon className="size-3.5 shrink-0 text-mute" aria-hidden />
			<h2 id={id} className="truncate text-ui-label text-ink">
				{label}
			</h2>
		</div>
	);
}
