import { cookies } from "next/headers";
import { useTranslations } from "next-intl";

import { readView, VIEW_COOKIE } from "@/applications/view";
import { BoardSkeleton } from "@/components/common/board";
import { ListGroupSkeleton } from "@/components/common/list";
import { NavbarSkeleton } from "@/components/navbar";

/** Keys for the placeholder rows, which have no ids of their own. */
const ROWS = ["one", "two", "three"];

/** The candidate's applications while they load, in the page's shape: the navbar, then its view. */
export default function Loading() {
	const t = useTranslations("applications");
	return (
		<div className="flex min-h-full flex-col">
			<NavbarSkeleton crumbs={[{ label: t("title") }]} />
			<ViewSkeleton label={t("loading")} />
		</div>
	);
}

/**
 * The view the candidate left (its cookie) while it loads: the board, or a stage's header and its
 * lines as an application's is (its status, the job, its basics, its end). Screen readers hear
 * `label`.
 */
async function ViewSkeleton({ label }: { label: string }) {
	const view = readView((await cookies()).get(VIEW_COOKIE)?.value);
	if (view === "columns") return <BoardSkeleton label={label} />;
	return (
		<div role="status">
			<span className="sr-only">{label}</span>
			<ListGroupSkeleton row={["status", "name", "details", "date"]} rows={ROWS} />
		</div>
	);
}
