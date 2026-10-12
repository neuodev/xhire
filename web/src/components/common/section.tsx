import type { ReactNode } from "react";

/** DESIGN.md's feature-card with a heading: one titled part of a page or form. */
export function Section({ title, children }: { title: string; children: ReactNode }) {
	return (
		<section className="flex flex-col gap-4 rounded-md border border-hairline bg-canvas-elevated p-6">
			<h2 className="text-heading-md text-ink">{title}</h2>
			{children}
		</section>
	);
}
