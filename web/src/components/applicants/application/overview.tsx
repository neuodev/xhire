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
import { useFormatter, useTranslations } from "next-intl";

import type { Fact, Flag, Found, Overview, Step } from "@/applications/overview";
import { type ApplicationIds, addressHref } from "@/components/applicants/application/address";
import { FlagGroup, FlagText, flagKey } from "@/components/applicants/application/flags";
import { AddressLink } from "@/components/applicants/application/open";
import { useStanding } from "@/components/applicants/application/panel";
import { NamedMark } from "@/components/applicants/application/tabs";
import { useAmount } from "@/components/applications/salary";
import { RowDate, rowVariants } from "@/components/common/list";
import { StatusIcon, statusOf } from "@/components/common/status";
import { StepsSkeleton, TimelineStep } from "@/components/common/timeline";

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
				<AddressLink
					href={href}
					data-track="application-stage"
					className="text-label-sm text-ink decoration-faint underline-offset-3 hover:underline"
				>
					{t(stage)}
				</AddressLink>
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
	const answers = useTranslations("applicants.application.answers");
	const amount = useAmount();
	return (fact) => {
		if (fact.kind === "title") return fact.title;
		if (fact.kind === "seniority") return answers(`seniority.options.${fact.level}`);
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
	return (
		<FlagGroup count={flags.length}>
			{flags.map((flag) => (
				<FlagRow
					key={flagKey(flag)}
					flag={flag}
					href={addressHref(ids, flag.found.tab, flag.found.view)}
				/>
			))}
		</FlagGroup>
	);
}

/** A flag, and where it was found, which it opens. */
function FlagRow({ flag, href }: { flag: Flag; href: string }) {
	const where = useWhere(flag.found);
	return (
		<li>
			<AddressLink href={href} data-track="application-flag" className={rowVariants()}>
				<FlagText flag={flag} />
				<span className="shrink-0 text-body-sm text-mute">{where}</span>
			</AddressLink>
		</li>
	);
}

/** Where a flag was found, by its view's name, or its stage's. */
function useWhere(found: Found): string {
	const t = useTranslations();
	if (found.tab === "assessment") return t("billing.stages.assessment");
	return t(`applicants.application.views.${found.view}`);
}
