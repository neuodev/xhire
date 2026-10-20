import { useTranslations } from "next-intl";

import { Skeleton } from "@/components/common/skeleton";

/** Keys for the placeholder rows, which have no ids of their own. */
const ENTRIES = ["one", "two", "three", "four"];
const TOKENS = ["one", "two"];

/**
 * An environment's settings and tokens in their shape while they load: on the vault's first
 * load, and each time another environment is picked.
 */
export function VaultSkeleton() {
	const t = useTranslations("admin.vault");
	return (
		<div role="status" className="flex flex-col gap-6">
			<span className="sr-only">{t("loading")}</span>
			<PanelSkeleton rows={ENTRIES} />
			<PanelSkeleton rows={TOKENS} />
		</div>
	);
}

function PanelSkeleton({ rows }: { rows: string[] }) {
	return (
		<div className="flex flex-col gap-4 rounded-md border border-hairline bg-canvas-elevated p-6">
			<div className="flex items-center justify-between">
				<Skeleton className="h-6 w-28" />
				<Skeleton className="h-8 w-20 rounded-full" />
			</div>
			<ul className="flex flex-col">
				{rows.map((row) => (
					<RowSkeleton key={row} />
				))}
			</ul>
		</div>
	);
}

function RowSkeleton() {
	return (
		<li className="flex items-center justify-between gap-4 border-b border-hairline py-3 last:border-b-0">
			<span className="flex flex-col gap-2">
				<Skeleton className="h-4 w-48" />
				<Skeleton className="h-3 w-64" />
			</span>
			<Skeleton className="h-8 w-24" />
		</li>
	);
}
