import { useTranslations } from "next-intl";

import { Skeleton } from "@/components/common/skeleton";

/**
 * A session while it loads, in the shape of a conversation: the navbar's crumb, then a message
 * of the recruiter's at the end of the line and the lines of a reply under it.
 */
export default function Loading() {
	const t = useTranslations("loading");
	return (
		<>
			<div className="flex h-12 shrink-0 items-center border-b border-hairline px-6">
				<Skeleton className="h-4 w-32" />
			</div>
			<section role="status" className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-6 py-6">
				<span className="sr-only">{t("page")}</span>
				<Skeleton className="h-10 w-2/3 self-end rounded-md" />
				<Skeleton className="h-4 w-3/4" />
				<Skeleton className="h-4 w-1/2" />
				<Skeleton className="h-4 w-2/3" />
			</section>
		</>
	);
}
