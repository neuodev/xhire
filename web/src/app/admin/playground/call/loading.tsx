import { useTranslations } from "next-intl";

import { Skeleton } from "@/components/common/skeleton";

/** Keys for the placeholder fields, which have no ids of their own. */
const FIELDS = ["kind", "stt", "llm", "tts", "language"];

/**
 * The playground while it loads: its title and intro, then its fields and button in their shape,
 * as the form (or a call's steps, which take the same shape) will draw them.
 */
export default function Loading() {
	const t = useTranslations("admin.playground.call");
	return (
		<section className="mx-auto flex w-full max-w-md flex-col gap-6 px-6 py-10">
			<span className="sr-only">{t("loading")}</span>
			<Skeleton className="h-6 w-32" />
			<Skeleton className="h-4 w-full" />
			{FIELDS.map((field) => (
				<Skeleton key={field} className="h-9 w-full" />
			))}
			<Skeleton className="h-9 w-40 rounded-pill" />
		</section>
	);
}
