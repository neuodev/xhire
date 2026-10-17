import { CardSkeleton, PageSkeleton } from "@/components/common/skeletons";

/**
 * A job while it loads, draft or published: its title, then its parts as cards (the basics, the
 * description, the skills).
 */
export default function Loading() {
	return (
		<PageSkeleton>
			<CardSkeleton lines={2} />
			<CardSkeleton lines={4} />
			<CardSkeleton lines={1} />
		</PageSkeleton>
	);
}
