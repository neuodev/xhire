/**
 * An application's overview: each stage on a timeline, with where the applicant stands in it (on
 * hover), its date and key facts, its name opening its tab; then every flag, each opening where it
 * was found.
 *
 *   ✓ Candidate analysis  24 Oct
 *   │ 1 flag, Weekly on GitHub
 *   ○ Assessment  27 Oct
 *     Rate limiter, 6 of 8 checks
 *
 *   ▲ Gap   No role listed, Apr 2021 to Jan 2022, 9 months        LinkedIn
 */

import { clock, STAGES, type Stage } from "@xhire/common";
import type { StageStates } from "@xhire/db/schemas";
import { TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";

import type { Fact, Flag, Found, Overview, Step } from "@/applications/overview";
import { type ApplicationIds, addressHref } from "@/components/applicants/application/address";
import { useStanding } from "@/components/applicants/application/panel";
import { NamedMark } from "@/components/applicants/application/tabs";
import { statusOf } from "@/components/applicants/properties";
import { useAmount } from "@/components/applications/salary";
import { GroupHeader, ListRows, RowDate, RowText, rowVariants } from "@/components/common/list";
import { StatusIcon } from "@/components/common/status";
import { StepsSkeleton, TimelineStep } from "@/components/common/timeline";

/** A month as a flag's details write it: "2021-04". */
const MONTH = /^\d{4}-\d{2}$/;

/** The timeline of the application's stages, then its flags. */
export function ApplicationOverview({
	ids,
	overview,
	states,
}: {
	ids: ApplicationIds;
	overview: Overview;
	states: StageStates;
}) {
	const t = useTranslations("applicants.application");
	return (
		<>
			<ol aria-label={t("timeline")} className="flex flex-col">
				{STAGES.map((stage) => (
					<StageStep
						key={stage}
						stage={stage}
						step={overview.steps[stage]}
						state={states[stage]}
						href={addressHref(ids, stage, null)}
					/>
				))}
			</ol>
			<Flags ids={ids} flags={overview.flags} />
		</>
	);
}

/** The timeline while it loads. */
export function ApplicationOverviewSkeleton() {
	const t = useTranslations("billing.stages");
	return <StepsSkeleton names={STAGES.map((stage) => t(stage))} />;
}

/** A stage: its mark, its name opening its tab, its date, and its key facts. */
function StageStep({
	stage,
	step,
	state,
	href,
}: {
	stage: Stage;
	step: Step;
	state: StageStates[Stage];
	href: string;
}) {
	const t = useTranslations("billing.stages");
	const standing = useStanding(state);
	const line = useFactsLine(step.facts, standing);
	const status = state === null ? "todo" : statusOf(state);
	return (
		<TimelineStep
			marker={
				<NamedMark name={standing}>
					<StatusIcon status={status} size="md" />
				</NamedMark>
			}
		>
			<h3 className="flex items-baseline gap-2">
				<Link
					href={href}
					data-track="application-stage"
					className="text-label-sm text-ink decoration-faint underline-offset-3 hover:underline"
				>
					{t(stage)}
				</Link>
				<Day at={step.at} />
			</h3>
			<p className="text-body-sm text-body">{line}</p>
		</TimelineStep>
	);
}

/** The day a stage last moved; nothing before it did. */
function Day({ at }: { at: number | null }) {
	if (at === null) return null;
	return <RowDate at={at} fit />;
}

/** A stage's facts in a line, as the locale lists them; where the applicant stands without any. */
function useFactsLine(facts: readonly Fact[], standing: string): string {
	const format = useFormatter();
	const worded = useFactWords();
	if (facts.length === 0) return standing;
	return format.list(facts.map(worded), { type: "unit", style: "short" });
}

/** What words a fact, each number in Western digits. */
function useFactWords(): (fact: Fact) => string {
	const t = useTranslations("applicants.application.facts");
	const amount = useAmount();
	return (fact) => {
		if (fact.kind === "title") return fact.title;
		if (fact.kind === "activity") return t(`activity.${fact.level}`);
		if (fact.kind === "length") return t("length", { time: clock(fact.seconds) });
		if (fact.kind === "questions")
			return t("questions", { done: amount(fact.done), total: amount(fact.total) });
		if (fact.kind === "checks")
			return t("checks", { met: amount(fact.met), total: amount(fact.total) });
		return t(fact.kind, { count: fact.count, amount: amount(fact.count) });
	};
}

/** Every flag from every stage, under their count; nothing without any. */
function Flags({ ids, flags }: { ids: ApplicationIds; flags: readonly Flag[] }) {
	const t = useTranslations("applicants.application.flags");
	const amount = useAmount();
	if (flags.length === 0) return null;
	return (
		<section className="-mx-2">
			<GroupHeader
				icon={<TriangleAlert aria-hidden className="size-3.5 text-mute" />}
				title={t("title")}
				count={amount(flags.length)}
				below="toolbar"
			/>
			<ListRows>
				{flags.map((flag) => (
					<FlagRow
						key={`${flag.kind}:${Object.values(flag.details).join()}`}
						flag={flag}
						href={addressHref(ids, flag.found.tab, flag.found.view)}
					/>
				))}
			</ListRows>
		</section>
	);
}

/** A flag: what it is, the details behind it, and where it was found, which it opens. */
function FlagRow({ flag, href }: { flag: Flag; href: string }) {
	const t = useTranslations("applicants.application.flags");
	const values = useDetailValues(flag.details);
	const where = useWhere(flag.found);
	return (
		<li>
			<Link href={href} data-track="application-flag" className={rowVariants()}>
				<TriangleAlert aria-hidden className="size-3.5 shrink-0 text-warning" />
				<RowText name={<span className="text-body-md text-ink">{t(`names.${flag.kind}`)}</span>}>
					{t(`details.${flag.kind}`, values)}
				</RowText>
				<span className="shrink-0 text-body-sm text-mute">{where}</span>
			</Link>
		</li>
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

/** Where a flag was found, by its view's name, or its stage's. */
function useWhere(found: Found): string {
	const t = useTranslations();
	if (found.tab === "assessment") return t("billing.stages.assessment");
	return t(`applicants.application.views.${found.view}`);
}
