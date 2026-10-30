import { useTranslations } from "next-intl";

import { Skeleton, varied } from "@/components/common/skeleton";

/** Keys for the placeholder lines, which have no ids of their own. */
const LINES = ["one", "two", "three", "four", "five", "six"];

/** Keys for the table of contents' placeholder links. */
const SECTIONS = ["one", "two", "three", "four"];

/**
 * A post while it loads, in its page's shape (blog/article.tsx): its topics, title, description
 * and byline (who wrote it, when, how long it reads); its preview image; then, beside its text,
 * its table of contents on wide screens.
 */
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
				<Skeleton className="h-4 w-64" />
			</div>
			<Skeleton className="aspect-[40/21] w-full rounded-lg" />
			<div className="grid grid-cols-1 gap-12 lg:grid-cols-[220px_minmax(0,1fr)]">
				<div className="hidden flex-col gap-3 lg:flex">
					<Skeleton className="h-3 w-20" />
					<div className="flex flex-col gap-2 border-hairline border-s ps-3">
						{SECTIONS.map((section, index) => (
							<Skeleton
								key={section}
								className="h-3.5"
								width={varied(index, { min: 6, max: 11, unit: "rem" })}
							/>
						))}
					</div>
				</div>
				<div className="flex max-w-3xl flex-col gap-3">
					{LINES.map((line, index) => (
						<Skeleton
							key={line}
							className="h-4"
							width={varied(index, { min: 80, max: 100, unit: "%" })}
						/>
					))}
				</div>
			</div>
		</main>
	);
}
