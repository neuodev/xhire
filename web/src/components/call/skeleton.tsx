import { useTranslations } from "next-intl";

import { Skeleton } from "@/components/common/skeleton";

/**
 * The lobby's checks (checklist.tsx), and whether each has a button at its end: the camera, the
 * microphone, and the speaker with its Play button.
 */
const CHECKS = [
	{ device: "camera", button: false },
	{ device: "microphone", button: false },
	{ device: "speaker", button: true },
];

/**
 * A call's page while it loads, in the shape of its lobby (lobby.tsx): the camera and the device
 * pickers on the start side; the title, the checks, the recording notice and Join on the end
 * side. The page reads who the candidate is and where the interview stands first, which takes a
 * moment. Screen readers hear that it is loading; the rest is hidden from them.
 */
export function CallSkeleton() {
	const t = useTranslations("loading");
	return (
		<div className="flex h-dvh flex-col bg-canvas text-ink">
			<main
				role="status"
				className="mx-auto grid w-full max-w-5xl flex-1 content-center items-center gap-8 overflow-y-auto p-6 md:grid-cols-[3fr_2fr] md:gap-12"
			>
				<span className="sr-only">{t("page")}</span>
				<div className="flex flex-col gap-3">
					<Skeleton className="aspect-video w-full rounded-lg" />
					<Skeleton className="h-9 w-full" />
				</div>
				<div className="flex flex-col items-start gap-6">
					<Skeleton className="h-8 w-56" />
					<ul className="w-full divide-y divide-hairline rounded-md border border-hairline bg-canvas-elevated">
						{CHECKS.map((check) => (
							<CheckSkeleton key={check.device} button={check.button} />
						))}
					</ul>
					<Skeleton className="h-4 w-3/4" />
					<Skeleton className="h-7 w-28 rounded-pill" />
				</div>
			</main>
		</div>
	);
}

/** One check of the lobby's list: its status, then its device and what to do, then its button. */
function CheckSkeleton({ button }: { button: boolean }) {
	return (
		<li className="flex items-center gap-3 px-4 py-3">
			<Skeleton className="size-7 shrink-0 rounded-full" />
			<div className="flex min-w-0 flex-1 flex-col gap-1.5">
				<Skeleton className="h-4 w-24" />
				<Skeleton className="h-3 w-40" />
			</div>
			<CheckButtonSkeleton show={button} />
		</li>
	);
}

/** A check's button at its end (the speaker's Play), as an app button; none for the others. */
function CheckButtonSkeleton({ show }: { show: boolean }) {
	if (!show) return null;
	return <Skeleton className="h-7 w-16 shrink-0 rounded-pill" />;
}
