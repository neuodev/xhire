"use client";

import { cx } from "class-variance-authority";
import { useTranslations } from "next-intl";
import { z } from "zod";

/**
 * Development only: a call's transcript as a conversation, in the inspector
 * (components/dev/inspector.tsx). The agent keeps it in the call's folder as LiveKit's chat
 * history writes it (agents/src/archive.ts): what the agent and the candidate said, line by line,
 * with each tool the agent called and what it answered between them. Lines are read loosely, as
 * LiveKit adds fields of its own; a kind of line it adds later shows by its kind alone.
 *
 *   { items: [{ type: "message", role: "assistant", content: ["Hi Sara"] },
 *             { type: "function_call", name: "start-question", args: "{\"id\":\"7c1e\"}" },
 *             { type: "function_call_output", name: "start-question", output: "ok", isError: false }] }
 *   → Agent: Hi Sara / start-question({"id":"7c1e"}) / → ok
 */

/** A part of a line: its text, or something that is not text (an image, audio), by its kind. */
const PartSchema = z.union([z.string(), z.looseObject({ type: z.string() })]);

/** A line someone said: the agent (assistant), the candidate (user), or an instruction. */
const MessageSchema = z.looseObject({
	id: z.string(),
	type: z.literal("message"),
	role: z.string(),
	content: z.array(PartSchema),
	interrupted: z.boolean().optional(),
});

/** A tool the agent called, with its arguments as the model wrote them (JSON). */
const CallSchema = z.looseObject({
	id: z.string(),
	type: z.literal("function_call"),
	name: z.string(),
	args: z.string(),
});

/** What a tool answered, or why it failed. */
const OutputSchema = z.looseObject({
	id: z.string(),
	type: z.literal("function_call_output"),
	name: z.string(),
	output: z.string(),
	isError: z.boolean(),
});

/** A line of any other kind LiveKit keeps (an agent handed over to another), by its kind. */
const OtherSchema = z.looseObject({ id: z.string(), type: z.string() });

/** The whole transcript, its lines in the order they came. */
const TranscriptSchema = z.looseObject({
	items: z.array(z.union([MessageSchema, CallSchema, OutputSchema, OtherSchema])),
});

/** One line of the transcript, of any kind. */
export type Line = z.infer<typeof TranscriptSchema>["items"][number];

/** The transcript's lines once read, or null when the file is not a transcript LiveKit wrote. */
export function transcriptLines(value: unknown): Line[] | null {
	const read = TranscriptSchema.safeParse(value);
	if (!read.success) return null;
	return read.data.items;
}

/** A call's conversation, line by line; nothing yet before anyone has spoken. */
export function Conversation({ lines }: { lines: Line[] }) {
	const t = useTranslations("inspect.conversation");
	if (lines.length === 0) return <p className="text-body-md text-body">{t("empty")}</p>;
	return (
		<ol className="flex flex-col gap-3">
			{lines.map((line) => (
				<LineView key={line.id} line={line} />
			))}
		</ol>
	);
}

/** One line: something said, a tool called, what it answered, or a kind of its own. */
function LineView({ line }: { line: Line }) {
	const message = MessageSchema.safeParse(line);
	if (message.success) return <Said message={message.data} />;
	const call = CallSchema.safeParse(line);
	if (call.success) return <Called call={call.data} />;
	const output = OutputSchema.safeParse(line);
	if (output.success) return <Answered output={output.data} />;
	return <Tool text={line.type} />;
}

/**
 * Something said: who said it above, then what, in its own direction (Arabic right to left), and
 * a word when the candidate cut the agent off mid-sentence.
 */
function Said({ message }: { message: z.infer<typeof MessageSchema> }) {
	return (
		<li className="flex flex-col gap-1">
			<span className="text-label-sm text-mute">
				<Speaker role={message.role} />
				<Interrupted shown={message.interrupted === true} />
			</span>
			<p dir="auto" className="whitespace-pre-wrap text-body-md text-ink">
				{message.content.map(partText).join(" ")}
			</p>
		</li>
	);
}

/** Who said a line, by its role: the agent, the candidate, or the role as LiveKit names it. */
function Speaker({ role }: { role: string }) {
	const t = useTranslations("inspect.conversation");
	if (role === "assistant") return t("agent");
	if (role === "user") return t("candidate");
	return role;
}

/** A part's text, or what it is when it is not text: "Hi Sara", or "[image_content]". */
function partText(part: z.infer<typeof PartSchema>): string {
	if (typeof part === "string") return part;
	return `[${part.type}]`;
}

function Interrupted({ shown }: { shown: boolean }) {
	const t = useTranslations("inspect.conversation");
	if (!shown) return null;
	return <span className="ms-2 text-warning">{t("interrupted")}</span>;
}

/** A tool the agent called: `start-question({"id":"7c1e"})`. */
function Called({ call }: { call: z.infer<typeof CallSchema> }) {
	return <Tool text={`${call.name}(${call.args})`} />;
}

/** What a tool answered, after an arrow, in red when it failed: `→ ok`. */
function Answered({ output }: { output: z.infer<typeof OutputSchema> }) {
	return <Tool text={`→ ${output.output}`} failed={output.isError} />;
}

/** A tool's line, quieter than what was said, as code: muted, or red when it failed. */
function Tool({ text, failed = false }: { text: string; failed?: boolean }) {
	const tone = failed ? "text-error" : "text-mute";
	return (
		<li dir="ltr" className={cx("whitespace-pre-wrap break-all font-mono text-body-sm", tone)}>
			{text}
		</li>
	);
}
