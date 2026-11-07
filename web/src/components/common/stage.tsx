import type { Stage } from "@xhire/common";
import { ClipboardCheck, CodeXml, type LucideIcon, ScanSearch, Video } from "lucide-react";

/**
 * Each stage's icon, as Linear heads a group with its status, the same for recruiters and
 * candidates: reading the CV, a video call, a task to hand in, code.
 */
const STAGE_ICONS: Record<Stage, LucideIcon> = {
	analysis: ScanSearch,
	screening: Video,
	assessment: ClipboardCheck,
	technical: CodeXml,
};

/** A stage's icon (STAGE_ICONS), decorative: its name is beside it. */
export function StageIcon({ stage }: { stage: Stage }) {
	const Icon = STAGE_ICONS[stage];
	return <Icon className="size-3.5 shrink-0 text-mute" aria-hidden />;
}
