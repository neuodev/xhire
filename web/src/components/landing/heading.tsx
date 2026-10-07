// A section's opening: a small eyebrow over the title, then one line saying what it shows.
export function Heading({
	eyebrow,
	title,
	description,
}: {
	eyebrow: string;
	title: string;
	description: string;
}) {
	return (
		<header className="mx-auto flex max-w-2xl flex-col items-center gap-3 px-6 text-center">
			<p className="text-label-sm text-mute">{eyebrow}</p>
			<h2 className="text-heading-lg text-ink sm:text-[44px] sm:leading-[1.25]">{title}</h2>
			<p className="text-body-lg text-body">{description}</p>
		</header>
	);
}
