import { useTranslations } from "next-intl";

import { Skeleton } from "@/components/common/skeleton";

// An applicant's page while it loads: the profile card beside the skills, in their shape.
export default function Loading() {
	const t = useTranslations("applicants");
	return (
		<section
			role="status"
			className="mx-auto grid w-full max-w-5xl gap-6 px-8 py-8 lg:grid-cols-2 lg:items-start"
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
			<div className="flex flex-col gap-4 rounded-md border border-hairline bg-canvas-elevated p-6">
				<Skeleton className="h-6 w-24" />
				<div className="flex flex-wrap gap-2">
					<Skeleton className="h-8 w-24" />
					<Skeleton className="h-8 w-20" />
					<Skeleton className="h-8 w-28" />
				</div>
			</div>
		</section>
	);
}
