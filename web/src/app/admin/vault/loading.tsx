import { Skeleton } from "@/components/common/skeleton";
import { VaultSkeleton } from "@/components/vault/skeleton";

/** Keys for the placeholder pills, which have no ids of their own. */
const TABS = ["production", "staging", "local"];

/** The vault while it loads: its title and environments, then its settings and tokens in their shape. */
export default function Loading() {
	return (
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
	);
}
