import { CardSkeleton, PageSkeleton } from "@/components/common/skeletons";

/** The candidate's settings while they load: the title, then the language and theme. */
export default function Loading() {
	return (
		<PageSkeleton>
			<CardSkeleton lines={2} />
		</PageSkeleton>
	);
}
