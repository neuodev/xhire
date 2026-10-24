import { route } from "@xhire/common";
import { useTranslations } from "next-intl";

import { NavbarSkeleton } from "@/components/navbar";
import { PanelSkeleton } from "@/components/vault/skeleton";

/** Keys for the placeholder rows, which have no ids of their own. */
const ROWS = ["one", "two"];

/** The publishing tokens while they load: the navbar's crumbs, then the list in its shape. */
export default function Loading() {
	const t = useTranslations("admin.blog");
	return (
		<>
			<NavbarSkeleton
				crumbs={[{ label: t("title"), href: route("adminBlog") }, { label: t("tokens.title") }]}
			/>
			<section role="status" className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-8 py-8">
				<span className="sr-only">{t("tokens.loading")}</span>
				<PanelSkeleton rows={ROWS} />
			</section>
		</>
	);
}
