import { TriangleAlert } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import type { ReactNode } from "react";

import type { Flag } from "@/applications/overview";
import { useAmount } from "@/components/applications/salary";
import { GroupHeader, ListRows, RowColumns, rowVariants } from "@/components/common/list";

/** A month as a flag's details write it: "2021-04". */
const MONTH = /^\d{4}-\d{2}$/;

/**
 * A group of rows, under their count when given; nothing with a count of none. 4px after the icon
 * makes the header's 8px gap the rows' 12px, so its title lines up with their names.
 */
export function RowGroup({
	icon,
	title,
	count,
	children,
}: {
	icon: ReactNode;
	title: string;
	count?: number;
	children: ReactNode;
}) {
	const amount = useAmount();
	if (count === 0) return null;
	const shown = count === undefined ? undefined : amount(count);
	return (
		<section className="-mx-2">
			<GroupHeader
				icon={<span className="me-1 flex">{icon}</span>}
				title={title}
				count={shown}
				below="toolbar"
			/>
			<ListRows>{children}</ListRows>
		</section>
	);
}

/** The flags' group; nothing without any. */
export function FlagGroup({ count, children }: { count: number; children: ReactNode }) {
	const t = useTranslations("applicants.application.flags");
	return (
		<RowGroup
			icon={<TriangleAlert aria-hidden className="size-3.5 text-mute" />}
			title={t("title")}
			count={count}
		>
			{children}
		</RowGroup>
	);
}

/** Flags where they were found: rows that open nothing. */
export function FoundFlags({ flags }: { flags: readonly Flag[] }) {
	return (
		<FlagGroup count={flags.length}>
			{flags.map((flag) => (
				<li key={flagKey(flag)} className={rowVariants()}>
					<FlagText flag={flag} />
				</li>
			))}
		</FlagGroup>
	);
}

/** A flag's key among the others: what it is, and the details behind it. */
export function flagKey(flag: Flag): string {
	return `${flag.kind}:${Object.values(flag.details).join()}`;
}

/** A flag: its mark, what it is, and the details behind it. */
export function FlagText({ flag }: { flag: Flag }) {
	const t = useTranslations("applicants.application.flags");
	const values = useDetailValues(flag.details);
	return (
		<>
			<TriangleAlert aria-hidden className="size-3.5 shrink-0 text-warning" />
			<RowColumns name={t(`names.${flag.kind}`)}>{t(`details.${flag.kind}`, values)}</RowColumns>
		</>
	);
}

/**
 * A flag's details as its message takes them: a month by its name, and a number twice, as itself
 * for the plural and in Western digits to show (`Shown`):
 *   { from: "2021-04", months: 9 } → { from: "Apr 2021", months: 9, monthsShown: "9" }
 */
function useDetailValues(details: Flag["details"]): Record<string, string | number> {
	const format = useFormatter();
	const amount = useAmount();

	/** A value's entries in the message. */
	function entries(key: string, value: string | number): [string, string | number][] {
		if (typeof value === "number")
			return [
				[key, value],
				[`${key}Shown`, amount(value)],
			];
		if (!MONTH.test(value)) return [[key, value]];
		const month = format.dateTime(new Date(`${value}-01T00:00:00Z`), {
			month: "short",
			year: "numeric",
			numberingSystem: "latn",
			timeZone: "UTC",
		});
		return [[key, month]];
	}
	return Object.fromEntries(Object.entries(details).flatMap(([key, value]) => entries(key, value)));
}
