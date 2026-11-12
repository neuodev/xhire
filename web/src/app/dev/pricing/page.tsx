import { isDev } from "@xhire/common";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Simulator } from "@/components/dev/pricing/simulator";

export const metadata: Metadata = { title: "Pricing simulator" };

/**
 * The pricing simulator: the cost model in src/cost, with controls to try prices against it.
 * Ours alone, so it exists only under `next dev`; everywhere else it is a 404.
 */
export default function Page() {
	if (!isDev()) notFound();
	return <Simulator />;
}
