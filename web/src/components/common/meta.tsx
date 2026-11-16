import type { ReactNode } from "react";

/**
 * A short fact under a title, as Linear's list rows show them: its 14px icon, then its words.
 *
 *   Web search engine
 *   ▂▄▆ Senior   ◷ 9 h
 */
export function MetaItem({ icon, children }: { icon: ReactNode; children: ReactNode }) {
	return (
		<span className="flex shrink-0 items-center gap-1">
			{icon}
			{children}
		</span>
	);
}
