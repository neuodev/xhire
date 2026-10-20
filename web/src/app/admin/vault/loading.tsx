import { ScrollText } from "lucide-react";
import { useTranslations } from "next-intl";

import { buttonVariants } from "@/components/common/button";
import { Skeleton } from "@/components/common/skeleton";
import { NavbarSkeleton } from "@/components/navbar";
import { VaultSkeleton } from "@/components/vault/skeleton";

/** Keys for the placeholder pills, which have no ids of their own. */
const TABS = ["production", "staging", "local"];

/**
 * The vault while it loads: the navbar with its access log button, then its title and
 * environments, then its settings and tokens in their shape.
 */
export default function Loading() {
	const t = useTranslations("admin.vault");
	return (
		<>
			<NavbarSkeleton crumbs={[{ label: t("title") }]}>
				<span className={buttonVariants({ variant: "secondary" })}>
					<ScrollText className="size-4" />
					{t("log.title")}
				</span>
			</NavbarSkeleton>
			<section className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-8 py-8">
				<div className="flex flex-wrap items-center justify-between gap-4">
					<Skeleton className="h-10 w-32" />
					<div className="flex gap-2">
						{TABS.map((tab) => (
							<Skeleton key={tab} className="h-8 w-24 rounded-full" />
						))}
					</div>
				</div>
				<VaultSkeleton />
			</section>
		</>
	);
}
