import type { Stage } from "@xhire/common";
import { cva, type VariantProps } from "class-variance-authority";
import { ClipboardCheck, CodeXml, type LucideIcon, ScanSearch, Video } from "lucide-react";

/**
 * Each stage's icon, as Linear heads a group with its status, the same for recruiters and
 * candidates: reading the CV, a video call, a task to hand in, code.
 */
const ICON_BY_STAGE: Record<Stage, LucideIcon> = {
	analysis: ScanSearch,
	screening: Video,
	assessment: ClipboardCheck,
	technical: CodeXml,
};

/** The icon's look: muted, or faint for a stage with no sign of the applicant. */
const icon = cva("size-3.5 shrink-0", {
	variants: { tone: { mute: "text-mute", faint: "text-faint" } },
	defaultVariants: { tone: "mute" },
});

/** A stage's icon (ICON_BY_STAGE), decorative: its name is beside it. */
export function StageIcon({
	stage,
	tone,
}: {
	stage: Stage;
	tone?: VariantProps<typeof icon>["tone"];
}) {
	const Icon = ICON_BY_STAGE[stage];
	return <Icon className={icon({ tone })} aria-hidden />;
}
