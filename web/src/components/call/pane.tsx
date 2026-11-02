import { cx } from "class-variance-authority";
import type { LucideIcon } from "lucide-react";
import { type ReactNode, useId } from "react";

/**
 * One of the technical interview's panes, as LeetCode lays them out: a surface under a 36px
 * header naming it, its `actions` at the header's end.
 */
export function Pane({
	label,
	icon: Icon,
	actions,
	className,
	children,
}: {
	label: string;
	icon: LucideIcon;
	actions?: ReactNode;
	className: string;
	children: ReactNode;
}) {
	const heading = useId();
	return (
		<section
			aria-labelledby={heading}
			className={cx(
				"flex flex-col overflow-hidden rounded-lg border border-hairline bg-canvas-elevated",
				className,
			)}
		>
			<header className="flex h-9 shrink-0 items-center gap-2 border-b border-hairline ps-3 pe-1">
				<Icon className="size-3.5 shrink-0 text-mute" aria-hidden />
				<h2 id={heading} className="text-ui-label text-ink">
					{label}
				</h2>
				<div className="ms-auto flex items-center gap-1">{actions}</div>
			</header>
			{children}
		</section>
	);
}
