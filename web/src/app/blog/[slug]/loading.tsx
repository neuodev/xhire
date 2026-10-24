import { useTranslations } from "next-intl";

import { Skeleton } from "@/components/common/skeleton";

/** Keys for the placeholder lines, which have no ids of their own. */
const LINES = ["one", "two", "three", "four", "five", "six"];

/** A post while it loads: its title, preview image and text, in their shape. */
export default function Loading() {
	const t = useTranslations("blog");
	return (
		<main
			role="status"
			className="mx-auto flex w-full max-w-6xl flex-col gap-10 px-6 py-12 md:py-16"
		>
			<span className="sr-only">{t("loading")}</span>
			<Skeleton className="h-5 w-24" />
			<div className="flex max-w-4xl flex-col gap-4">
				<Skeleton className="h-3 w-32" />
				<Skeleton className="h-12 w-4/5" />
				<Skeleton className="h-5 w-3/5" />
			</div>
			<Skeleton className="aspect-[40/21] w-full rounded-lg" />
			<div className="grid grid-cols-1 gap-12 lg:grid-cols-[220px_minmax(0,1fr)]">
				<div className="hidden lg:block" />
				<div className="flex max-w-3xl flex-col gap-3">
					{LINES.map((line) => (
						<Skeleton key={line} className="h-4 w-full" />
					))}
				</div>
			</div>
		</main>
	);
}
