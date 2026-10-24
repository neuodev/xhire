import { useTranslations } from "next-intl";

import { Skeleton } from "@/components/common/skeleton";
import { NavbarSkeleton } from "@/components/navbar";

/** Keys for the placeholder lines and properties, which have no ids of their own. */
const LINES = ["one", "two", "three", "four", "five"];
const PROPERTIES = ["language", "address", "tags"];

/**
 * A post's editor while it loads, in its shape: the title and text in the document column, the
 * properties and preview image in the column beside it.
 */
export default function Loading() {
	const t = useTranslations("admin.blog");
	return (
		<>
			<NavbarSkeleton crumbs={[{ label: t("title") }, null]} />
			<div role="status" className="grid min-h-full lg:grid-cols-[minmax(0,1fr)_22rem]">
				<span className="sr-only">{t("editor.loading")}</span>
				<div className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-8 py-12">
					<Skeleton className="h-10 w-2/3" />
					<div className="flex flex-col gap-3 pt-2">
						{LINES.map((line) => (
							<Skeleton key={line} className="h-4 w-full" />
						))}
					</div>
				</div>
				<div className="flex flex-col gap-8 border-hairline border-t px-5 py-8 lg:border-s lg:border-t-0">
					<div className="flex flex-col gap-3">
						{PROPERTIES.map((property) => (
							<PropertySkeleton key={property} />
						))}
					</div>
					<div className="flex flex-col gap-2">
						<Skeleton className="h-3 w-20" />
						<Skeleton className="h-12 w-full" />
					</div>
					<Skeleton className="aspect-[40/21] w-full rounded-md" />
				</div>
			</div>
		</>
	);
}

function PropertySkeleton() {
	return (
		<div className="grid grid-cols-[7rem_minmax(0,1fr)] items-center gap-2">
			<Skeleton className="h-3 w-16" />
			<Skeleton className="h-6 w-full" />
		</div>
	);
}
