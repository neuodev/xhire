/** The properties one of ours shows in its editor, an assessment or a question. */

import type { CuratedUsage } from "@xhire/db/schemas";
import { ExternalLink } from "lucide-react";
import { useTranslations } from "next-intl";

import { useAmount } from "@/components/applications/salary";
import { Property, StatusValue } from "@/components/common/document";
import { FieldError } from "@/components/common/field";
import { type Option, Select } from "@/components/common/select";

/** Where it stands, as a dot and a word: grey for a draft, blue once published. */
export function StatusProperty({ published }: { published: boolean }) {
	const t = useTranslations("admin.curated");
	const status = published ? "published" : "draft";
	return (
		<Property label={t("editor.status")}>
			<StatusValue status={status}>{t(`status.${status}`)}</StatusValue>
		</Property>
	);
}

/** A property picked from a list, a faint sample while unset; nothing clears it. */
export function ChoiceProperty({
	id,
	label,
	value,
	options,
	sample,
	error,
	onPick,
}: {
	id: string;
	label: string;
	value: string | null;
	options: Option[];
	sample: string;
	error: string | undefined;
	onPick(value: string): void;
}) {
	return (
		<Property id={id} label={label} notes={<FieldError message={error} />}>
			<Select
				id={id}
				value={value}
				options={options}
				placeholder={{ label: sample }}
				look="property"
				invalid={error !== undefined}
				onChange={(picked) => {
					if (picked !== null) onPick(picked);
				}}
			/>
		</Property>
	);
}

/** The jobs using it; nothing while none does, as with a new one. */
export function UsageProperty({ usage }: { usage: CuratedUsage }) {
	const t = useTranslations("admin.curated.editor");
	return <Property label={t("usage")}>{useUsed(usage)}</Property>;
}

/**
 * The jobs using it in words, each kind left out while none is; null, and no property, for none.
 *   0 and 0 → null;  3 and 0 → "3 drafts";  3 and 4 → "3 drafts, 4 published jobs"
 */
function useUsed({ drafts, published }: CuratedUsage): string | null {
	const t = useTranslations("admin.curated.editor.used");
	const amount = useAmount();
	const inDrafts = t("drafts", { count: drafts, shown: amount(drafts) });
	const inPublished = t("published", { count: published, shown: amount(published) });
	if (drafts === 0 && published === 0) return null;
	if (published === 0) return inDrafts;
	if (drafts === 0) return inPublished;
	return t("both", { drafts: inDrafts, published: inPublished });
}

/**
 * Where it came from, a link named by `name` ("LeetCode #1"), else by its site; nothing for one we
 * wrote. `kind` names it in the analytics id ("open-question-source").
 *   "https://github.com/acme/rate-limiter" → github.com
 */
export function SourceProperty({
	url,
	name,
	kind,
}: {
	url: string | null;
	name?: string;
	kind: "assessment" | "question";
}) {
	const t = useTranslations("admin.curated.editor");
	if (url === null) return null;
	return (
		<Property label={t("source")}>
			<a
				href={url}
				target="_blank"
				rel="noreferrer"
				dir="ltr"
				data-track={`open-${kind}-source`}
				className="flex h-8 min-w-0 items-center gap-1.5 rounded-sm px-2 text-body-md text-ink hover:bg-hairline-soft"
			>
				<span className="truncate">{name ?? new URL(url).host}</span>
				<ExternalLink className="size-3.5 shrink-0 text-mute" aria-hidden />
			</a>
		</Property>
	);
}
