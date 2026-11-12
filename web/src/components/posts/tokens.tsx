import type { UserId } from "@xhire/common";
import type { BlogToken } from "@xhire/db/schemas";
import { KeyRound } from "lucide-react";
import { useFormatter, useNow, useTranslations } from "next-intl";

import type { TeamMember } from "@/blog/authors";
import { Empty } from "@/components/common/empty";
import { ListRows, ListSummary, rowVariants } from "@/components/common/list";
import { Tooltip } from "@/components/common/tooltip";
import { CreateBlogToken, RevokeBlogToken } from "@/components/posts/token";

/**
 * The blog's publishing tokens, as a Linear list across the page: one dense row per token, the
 * newest first, how many there are and what they do being in the navbar (BlogTokensSummary); until
 * there is one, the page introduces them instead, with the way to make the first.
 *
 *   ⚿  Xsocial  xb_Lr7Wq0aP…   Made by Galal · last used 2 hours ago       [Revoke]   11 Oct
 *   ⚿  old test  xb_9dKe31Vm…   Made by Omar · never used          Revoked 3 days ago    2 Oct
 */
export function BlogTokens({ tokens, team }: { tokens: BlogToken[]; team: TeamMember[] }) {
	if (tokens.length === 0) return <NoTokens />;
	return (
		<section className="flex flex-col">
			<ListRows>
				{tokens.map((token) => (
					<TokenRow key={token.id} token={token} team={team} />
				))}
			</ListRows>
		</section>
	);
}

/** How many tokens there are and what they do, for the navbar; nothing before the first token. */
export function BlogTokensSummary({ tokens }: { tokens: BlogToken[] }) {
	const t = useTranslations("admin.blog.tokens");
	if (tokens.length === 0) return null;
	return <ListSummary count={t("count", { count: tokens.length })} detail={t("description")} />;
}

/**
 * The page while there is no token, as the blog's is while it has no post (EmptyBlog): what
 * tokens are for, and the way to make the first.
 */
function NoTokens() {
	const t = useTranslations("admin.blog.tokens");
	return (
		<Empty
			picture={<EmptyTokens />}
			title={t("title")}
			intro={t("intro")}
			action={<CreateBlogToken />}
		/>
	);
}

/** Where the picture's plates are centred across it, in its units. */
const MIDDLE = 80;

/** Where the top plate's face is centred down the picture, in its units. */
const TOP_FACE = 44;

/** How far each plate sits under the one above it, in the picture's units. */
const PLATE_GAP = 14;

/** How thick each plate is: its edge is drawn this far under its face, in the picture's units. */
const PLATE_DEPTH = 5;

/** How far the key floats over the top plate's face, in the picture's units. */
const KEY_LIFT = 10;

/**
 * A plate's face, drawn flat around the origin for isometric() to lay down: a 52-unit square
 * with its corners rounded by 8.
 */
const FACE = { x: -26, y: -26, width: 52, height: 52, rx: 8 };

/**
 * How far a laid-down face's left and right corners reach from its middle: the square's side,
 * which isometric() turns into its half-width, less what the rounding cuts off there:
 *   52 − 8 × (2 − √2) ≈ 52 − 4.69 = 47.31
 */
const CORNER = FACE.width - FACE.rx * (2 - Math.SQRT2);

/**
 * The plates, back to front: where each face is centred down the picture, how strongly its
 * outline shows, the lower ones fading, and its face's fill, the top one raised in the hairline
 * grey, the others in the page's own colour.
 *   TOP_FACE 44, PLATE_GAP 14 → faces at 72, 58, 44
 */
const PLATES = [
	{ y: TOP_FACE + 2 * PLATE_GAP, opacity: 0.35, face: "var(--canvas-elevated)" },
	{ y: TOP_FACE + PLATE_GAP, opacity: 0.65, face: "var(--canvas-elevated)" },
	{ y: TOP_FACE, opacity: 1, face: "var(--hairline-soft)" },
];

/**
 * A key lying along its x axis, drawn flat around the origin for isometric() to lay down: a bow
 * of radius 8 centred at (−12, 0), a shaft 5 wide out to its tip at (18, 0), and two teeth under
 * it. Its hole is drawn apart, as only the key has one, not its shadow.
 */
const KEY = "M-4.4-2.5A8 8 0 1 0-4.4 2.5H4v5h4v-5h3v4h4v-4h1l2-2.5-2-2.5z";

/**
 * How the key lies on the plate: turned along the face's diagonal, so once laid down it runs
 * across the plate from left to right, and shrunk to 85%, so it stays within the face.
 */
const KEY_POSE = "rotate(-45) scale(.85)";

/**
 * Three plates stacked in isometric view, fading as they go down, then on the top one a key's
 * dashed shadow, and the key floating over it. Drawn in the text colour on the theme's own
 * surfaces, so it suits light and dark alike. Its view is cropped to the drawing, strokes
 * included (the plates' sides at 80 ± 47.31, less half a stroke: x from 31.95 to 128.05), so its
 * edge lines up with the text under it. The vault's tokens page shows it too, while it has none.
 */
export function EmptyTokens() {
	return (
		<svg
			width="80"
			height="68"
			viewBox="31.95 19.6 96.1 81.8"
			fill="none"
			stroke="currentColor"
			strokeWidth="1.5"
			strokeLinecap="round"
			strokeLinejoin="round"
			aria-hidden="true"
			className="text-mute"
		>
			{PLATES.map((plate) => (
				<Plate key={plate.y} plate={plate} />
			))}
			<g transform={`${isometric(TOP_FACE)} ${KEY_POSE}`} strokeDasharray="2 3" opacity=".4">
				<path d={KEY} />
			</g>
			<g transform={`${isometric(TOP_FACE - KEY_LIFT)} ${KEY_POSE}`} fill="var(--canvas-elevated)">
				<path d={KEY} />
				<circle cx="-14" r="3" />
			</g>
		</svg>
	);
}

/**
 * One plate, PLATE_DEPTH thick: a copy of its face that far under it, the two short sides that
 * join them at its left and right corners, then its face over them, so only its front rim shows.
 * Its strokes fade by its opacity while its fills stay solid, so the plate over it hides it.
 */
function Plate({ plate }: { plate: (typeof PLATES)[number] }) {
	return (
		<g strokeOpacity={plate.opacity}>
			<rect transform={isometric(plate.y + PLATE_DEPTH)} {...FACE} fill="var(--canvas-elevated)" />
			<path d={sides(plate.y)} />
			<rect transform={isometric(plate.y)} {...FACE} fill={plate.face} />
		</g>
	);
}

/**
 * The two short sides of the plate whose face is centred at y, down from its left and right
 * corners:
 *   sides(44) → "M32.69… 44v5M127.31… 44v5"
 */
function sides(y: number): string {
	return `M${MIDDLE - CORNER} ${y}v${PLATE_DEPTH}M${MIDDLE + CORNER} ${y}v${PLATE_DEPTH}`;
}

/**
 * The transform that lays a drawing made flat around the origin down in isometric view, centred
 * at (MIDDLE, y): a step along its x axis goes 1 right and ½ down, a step along its y axis 1 left
 * and ½ down, so the 52-unit face becomes a diamond 104 wide and 52 tall.
 *   isometric(44) → "matrix(1 .5 -1 .5 80 44)"
 */
function isometric(y: number): string {
	return `matrix(1 .5 -1 .5 ${MIDDLE} ${y})`;
}

/**
 * One token, as one dense line: its key, its name and start (never the token), who made it and
 * when it was last used, in grey; then, on hover, the way to revoke it, or when it was; and the
 * day it was made.
 */
function TokenRow({ token, team }: { token: BlogToken; team: TeamMember[] }) {
	const t = useTranslations("admin.blog.tokens");
	const format = useFormatter();
	const who = nameOf({ team, userId: token.createdBy, unknown: t("someone") });
	return (
		<li className={rowVariants({ muted: token.revokedAt !== null })}>
			<KeyRound className="size-4 shrink-0 text-mute" aria-hidden />
			<span dir="auto" className="max-w-[30%] shrink-0 truncate text-body-md text-ink">
				<bdi>{token.name}</bdi>
			</span>
			<Tooltip content={t("hintTitle")}>
				<code dir="ltr" className="shrink-0 font-mono text-body-sm text-faint">
					{token.hint}…
				</code>
			</Tooltip>
			<span className="min-w-0 flex-1 truncate text-body-sm text-mute">
				{t("made", { who })}
				{" · "}
				<Used token={token} />
			</span>
			<TokenState token={token} />
			<span className="w-14 shrink-0 text-end text-body-sm text-mute">
				{format.dateTime(token.createdAt, {
					day: "numeric",
					month: "short",
					numberingSystem: "latn",
				})}
			</span>
		</li>
	);
}

/** When it last published, or that it never has. */
function Used({ token }: { token: BlogToken }) {
	const t = useTranslations("admin.blog.tokens");
	const format = useFormatter();
	const now = useNow();
	if (token.lastUsedAt === null) return t("unused");
	return t("used", { when: format.relativeTime(token.lastUsedAt, now) });
}

/** The way to revoke a live token, on hover; when a revoked one was. */
function TokenState({ token }: { token: BlogToken }) {
	const t = useTranslations("admin.blog.tokens");
	const format = useFormatter();
	const now = useNow();
	if (token.revokedAt === null) return <RevokeBlogToken token={token} />;
	return (
		<span className="shrink-0 text-body-sm text-mute">
			{t("revoked", { when: format.relativeTime(token.revokedAt, now) })}
		</span>
	);
}

/**
 * Who made a token, as the list names them: their name, else their email, else `unknown` (an
 * account deleted since).
 *   Galal Adel → "Galal Adel";  { name: null, email: "omar@xhire.net" } → "omar@xhire.net"
 */
function nameOf({
	team,
	userId,
	unknown,
}: {
	team: TeamMember[];
	userId: UserId;
	unknown: string;
}): string {
	const member = team.find(({ id }) => id === userId);
	if (member === undefined) return unknown;
	return member.name ?? member.email ?? unknown;
}
