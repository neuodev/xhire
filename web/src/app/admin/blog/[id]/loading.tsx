import { useTranslations } from "next-intl";

import { type LoadingProperty, PropertiesSkeleton } from "@/components/common/document";
import { Skeleton } from "@/components/common/skeleton";
import { NavbarSkeleton } from "@/components/navbar";

/** Keys for the placeholder lines, which have no ids of their own. */
const LINES = ["one", "two", "three", "four", "five"];

/**
 * A post's editor while it loads, in its shape (posts/editor.tsx): the navbar with its Publish
 * and menu buttons; the title and text in the document column; beside it the properties' cards:
 * where it stands, its language and address under "Properties", then its authors, its
 * description, its tags and its preview image, a card each. Screen readers hear that it is
 * loading.
 */
export default function Loading() {
	const t = useTranslations("admin.blog");
	/** The "Properties" card's labels: where it stands, its language and its address. */
	const properties: LoadingProperty[] = [
		t("editor.status"),
		t("editor.language"),
		t("editor.address"),
	];
	/** A card each after it: the authors, the description, the tags and the preview image. */
	const cards: LoadingProperty[][] = [
		[{ label: t("editor.authors"), value: "chips" }],
		[{ label: t("editor.description"), value: "text" }],
		[{ label: t("editor.tags"), value: "chips" }],
		[{ label: t("editor.image"), value: "image" }],
	];
	return (
		<>
			<NavbarSkeleton crumbs={[{ label: t("title") }, null]}>
				<Skeleton className="size-6 rounded-full" />
				<Skeleton className="size-6 rounded-full" />
			</NavbarSkeleton>
			<div role="status" className="grid flex-1 lg:grid-cols-[minmax(0,1fr)_22rem]">
				<span className="sr-only">{t("editor.loading")}</span>
				<div className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-8 py-12">
					<Skeleton className="h-10 w-2/3" />
					<div className="flex flex-col gap-3 pt-2">
						{LINES.map((line) => (
							<Skeleton key={line} className="h-4 w-full" />
						))}
					</div>
				</div>
				<PropertiesSkeleton labels={properties} cards={cards} />
			</div>
		</>
	);
}
