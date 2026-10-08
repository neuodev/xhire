import { Check } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";

import { CvLink } from "@/components/candidates/cv";

// The stages an application goes through, in order, as the landing page tells them: sent, then
// screening, the screening call, the technical task and the interview.
const STAGES = ["applied", "screening", "call", "task", "interview"] as const;
type Stage = (typeof STAGES)[number];

// Where every application stands for now. Moving it along (and stopping it) is the engine's,
// which does not run the stages yet, so this timeline only shows what comes.
const CURRENT: Stage = "screening";

// How a stage stands against the current one: behind it "done", at it "current", ahead of it
// "next". With screening current: applied is done, screening current, the call, task and
// interview next.
type Standing = "done" | "current" | "next";

function standing(stage: Stage): Standing {
	const index = STAGES.indexOf(stage);
	const current = STAGES.indexOf(CURRENT);
	if (index < current) return "done";
	if (index === current) return "current";
	return "next";
}

// What the first stage tells of the application: when it was sent, and with which CV.
type Sent = { appliedAt: number; cvId: string; cvName: string };

// Where the candidate's application to a job stands: each stage with what happens in it, the
// ones done checked, the current one marked.
export function Timeline({ sent }: { sent: Sent }) {
	const t = useTranslations("application");
	return (
		<ol aria-label={t("title")} className="flex flex-col">
			{STAGES.map((stage) => (
				<Step key={stage} stage={stage} standing={standing(stage)} sent={sent} />
			))}
		</ol>
	);
}

// One stage: its marker on the line joining the stages, its name and standing, and what happens
// in it. The line runs down from each marker but the last's.
function Step({ stage, standing, sent }: { stage: Stage; standing: Standing; sent: Sent }) {
	const t = useTranslations("application");
	const format = useFormatter();
	// Only the first stage's text uses these: "You applied on Oct 8, 2026 with cv.pdf.", the
	// CV's name (its <cv> tag) opening the PDF.
	const body = t.rich(`stages.${stage}.body`, {
		date: format.dateTime(sent.appliedAt, { dateStyle: "medium" }),
		name: sent.cvName,
		cv: () => <CvLink id={sent.cvId} name={sent.cvName} className="text-ink underline" />,
	});

	return (
		<li
			aria-current={standing === "current" ? "step" : undefined}
			className="group relative flex gap-4 pb-6 last:pb-0"
		>
			<span
				aria-hidden
				className="absolute start-[11px] top-7 bottom-1 w-px bg-hairline group-last:hidden"
			/>
			<Marker standing={standing} />
			<div className="flex min-w-0 flex-col gap-1">
				<div className="flex flex-wrap items-center gap-2">
					<h3 className="text-label-sm text-ink">{t(`stages.${stage}.title`)}</h3>
					<span data-standing={standing} className={badge}>
						{t(`standings.${standing}`)}
					</span>
				</div>
				<p className="text-body-sm text-body">{body}</p>
			</div>
		</li>
	);
}

const badge =
	"rounded-pill px-2 py-0.5 text-body-sm text-mute data-[standing=current]:bg-link-soft data-[standing=current]:text-link";

// A stage's marker: checked once done, filled while current, hollow while ahead.
function Marker({ standing }: { standing: Standing }) {
	if (standing === "done") {
		return (
			<span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-ink text-on-primary">
				<Check className="size-3.5" aria-hidden />
			</span>
		);
	}
	if (standing === "current") {
		return (
			<span className="flex size-6 shrink-0 items-center justify-center rounded-full border-2 border-link">
				<span className="size-2 rounded-full bg-link" />
			</span>
		);
	}
	return <span className="size-6 shrink-0 rounded-full border-2 border-hairline bg-canvas" />;
}
