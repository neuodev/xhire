/**
 * A section's opening: when it needs one, a small eyebrow over the title; then the title; then,
 * when it needs one, a line saying what it shows.
 */
export function Heading({
	eyebrow,
	title,
	description,
}: {
	eyebrow?: string;
	title: string;
	description?: string;
}) {
	return (
		<header className="mx-auto flex max-w-2xl flex-col items-center gap-3 px-6 text-center">
			<Eyebrow text={eyebrow} />
			<h2 className="text-heading-lg text-ink sm:text-[44px] sm:leading-[1.25]">{title}</h2>
			<Description text={description} />
		</header>
	);
}

/** The small, muted label over the title, or nothing when the section has none. */
function Eyebrow({ text }: { text: string | undefined }) {
	if (!text) return null;
	return <p className="text-label-sm text-mute">{text}</p>;
}

/** The line under the title saying what the section shows, or nothing when it has none. */
function Description({ text }: { text: string | undefined }) {
	if (!text) return null;
	return <p className="text-body-lg text-body">{text}</p>;
}
