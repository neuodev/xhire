import { useTranslations } from "next-intl";

import { Skeleton } from "@/components/common/skeleton";

/** Keys for the placeholder cards, which have no ids of their own. */
const CARDS = ["one", "two", "three"];

/** The blog while it loads: its title and description, known already, and cards in their shape. */
export default function Loading() {
	const t = useTranslations("blog");
	return (
		<main
			role="status"
			className="mx-auto flex w-full max-w-6xl flex-col gap-12 px-6 py-16 md:py-24"
		>
			<span className="sr-only">{t("loading")}</span>
			<header aria-hidden className="flex max-w-2xl flex-col gap-3">
				<h1 className="text-display-xl text-ink">{t("title")}</h1>
				<p className="text-body text-body-lg">{t("description")}</p>
			</header>
			<ul className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
				{CARDS.map((card) => (
					<CardSkeleton key={card} />
				))}
			</ul>
		</main>
	);
}

/** A post's card, by its preview image, title, description and date. */
function CardSkeleton() {
	return (
		<li className="flex flex-col overflow-hidden rounded-md border border-hairline bg-canvas-elevated">
			<Skeleton className="aspect-[40/21] w-full rounded-none" />
			<div className="flex flex-col gap-3 p-6">
				<Skeleton className="h-3 w-24" />
				<Skeleton className="h-6 w-3/4" />
				<Skeleton className="h-4 w-full" />
				<Skeleton className="h-3 w-28" />
			</div>
		</li>
	);
}
