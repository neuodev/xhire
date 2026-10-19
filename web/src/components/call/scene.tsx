import type { ReactNode } from "react";

/**
 * One column, every part on its start edge: the drawing, the text, announced as it changes, then
 * the actions, which take no space when there are none.
 */
export function Scene({
	drawing,
	children,
	actions,
	live = "polite",
}: {
	drawing: ReactNode;
	children: ReactNode;
	actions?: ReactNode;
	live?: "polite" | "assertive";
}) {
	return (
		<div className="flex w-full max-w-sm flex-col items-start">
			<div className="mb-7">{drawing}</div>
			<div aria-live={live} className="flex flex-col items-start gap-2">
				{children}
			</div>
			<div className="mt-5 flex flex-col items-start gap-3 empty:hidden">{actions}</div>
		</div>
	);
}
