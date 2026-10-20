import { CardSkeleton, PageSkeleton } from "@/components/common/skeletons";

/** The admin's settings while they load: the title, then the language and theme. */
export default function Loading() {
	return (
		<PageSkeleton>
			<CardSkeleton lines={2} />
		</PageSkeleton>
	);
}
