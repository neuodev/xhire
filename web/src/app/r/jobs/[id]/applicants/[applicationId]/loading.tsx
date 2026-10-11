import { useTranslations } from "next-intl";

import { Skeleton } from "@/components/common/skeleton";

// An applicant's page while it loads: the profile card beside the CV, in their shape.
export default function Loading() {
	const t = useTranslations("applicants");
	return (
		<section
			role="status"
			className="mx-auto grid w-full max-w-6xl gap-6 px-8 py-8 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:items-start"
		>
			<span className="sr-only">{t("loadingOne")}</span>
			<Skeleton className="h-5 w-40 lg:col-span-2" />
			<div className="flex flex-col gap-4 rounded-md border border-hairline bg-canvas-elevated p-6">
				<div className="flex items-center gap-4">
					<Skeleton className="size-14 rounded-full!" />
					<Skeleton className="h-6 w-40" />
				</div>
				<Skeleton className="h-4 w-3/4" />
				<Skeleton className="h-4 w-1/2" />
				<Skeleton className="h-4 w-2/3" />
			</div>
			<Skeleton className="h-14 rounded-md! md:h-[75vh]" />
		</section>
	);
}
