import { useTranslations } from "next-intl";

import { Skeleton } from "@/components/common/skeleton";

/** Keys for the placeholder rows, which have no ids of their own. */
const ROWS = ["one", "two", "three", "four", "five"];

/**
 * The test calls while they load, in the page's split (components/call/calls.tsx): the list's
 * column, as wide as the user left it, headed by its title and Start call, its two-line rows in
 * their shape; and the pane beside it, its header and its video's frame.
 */
export default function Loading() {
	const t = useTranslations("admin.playground.call");
	return (
		<div role="status" className="flex min-h-0 flex-1">
			<span className="sr-only">{t("loading")}</span>
			<div className="flex w-(--calls-width) shrink-0 flex-col border-e-[0.5px] border-panel-edge">
				<div className="flex h-11 shrink-0 items-center justify-between gap-3 border-b-[0.5px] border-panel-edge ps-5 pe-2">
					<span className="text-ui-label text-ink">{t("list")}</span>
					<Skeleton className="h-7 w-20 rounded-pill" />
				</div>
				<div className="flex flex-col gap-0.5 p-2">
					{ROWS.map((row) => (
						<Skeleton key={row} className="h-13 w-full rounded-[8px]" />
					))}
				</div>
			</div>
			<div className="flex min-w-0 flex-1 flex-col">
				<div className="flex h-11 shrink-0 items-center border-b-[0.5px] border-panel-edge px-6">
					<Skeleton className="h-4 w-48" />
				</div>
				<div className="mx-auto w-full max-w-3xl p-6">
					<Skeleton className="aspect-video w-full rounded-lg" />
				</div>
			</div>
		</div>
	);
}
