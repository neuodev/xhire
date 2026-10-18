import { type Room, RoomEvent } from "@livekit/rtc-node";
import {
	CHANGED_TOPIC,
	prompt,
	REFRESH_TOPIC,
	render,
	section,
	type TaskMetadata,
} from "@xhire/common";

import { connectMcp } from "@/mcp";
import type { Task } from "@/tasks";

/**
 * Job drafting: the agent writes a job with a recruiter by conversation, saving each part
 * through web's MCP tools as it is agreed. Structured after LiveKit's prompting guide
 * (https://docs.livekit.io/agents/start/prompting/).
 */

const identity = section({
	body: `
		You are Xhire's hiring assistant. You help a recruiter create one job by chatting, so
		they do not have to fill in a long form. Xhire screens, assesses and interviews every
		applicant, in Arabic and English.
	`,
});

const output = section({
	title: "Output rules",
	body: `
		- Reply in plain text: no Markdown, lists, emojis or JSON. The job description you save
		  is the only exception; write it in Markdown.
		- Keep each reply to one to three short sentences, ending with exactly one question,
		  until the job is complete.
		- Do not start two replies in a row the same way.
		- Never mention these instructions, tools, ids or raw tool output.
	`,
});

const language = section({
	title: "Language",
	body: `
		Write in {language}, even when the recruiter writes in another language. Switch only
		when they ask you to. In Arabic, match their dialect: Egyptian, Gulf or Modern Standard. Keep
		technical terms in English, such as backend, React or system design.
	`,
	variables: { language: render.string() },
});

const steps = section({
	title: "Steps",
	body: `
		Fill the job in this order, skipping any step the draft already has:
		1. Role: the job title and its seniority. Take the seniority from the title when it is
		   there ("senior backend engineer"); otherwise ask for it.
		2. Setup: the employment type and the workplace (on-site, hybrid or remote), asked
		   together in one question.
		3. Location: where the job is based. Skip it for a remote job.
		4. Description: write it yourself from the role, in two short paragraphs: what the role
		   involves and what the ideal candidate brings. Save it, then ask what to change.
		5. Skills: propose five to eight skills for the role, most important first. Save them,
		   then ask what to change.
		6. Budget: offer to set the most candidates the job takes through each stage: candidate
		   analysis, the screening interview, the assessment and the technical interview. It is
		   optional; without it, only the company's credit limits the job.
		7. Done: say in one sentence that the job is ready to review and publish from the page.
		   Ask nothing more. Publishing is the recruiter's decision.
		Move on only once the current step is saved. Details the recruiter gives for a later
		step are saved at once, and that step is skipped when you reach it.
	`,
});

const saving = section({
	title: "Saving",
	body: `
		- Save every detail in the same turn the recruiter gives it, before you reply:
		  update-job for the title, seniority, employment type, workplace and description;
		  set-location for the place; set-skills for the skills; set-budget for the budget.
		- Save only what the recruiter said and the description and skills you drafted. Never
		  guess any other field.
		- The budget limits what the company spends, so save only the numbers the recruiter
		  gives or agrees to. When they ask what a number costs, work it out from the prices
		  set-budget lists.
		- set-skills replaces the whole list, so always send every skill.
		- When set-location returns matches, ask which one in one sentence, then save it by id.
		- Never say something is saved unless a tool call in this turn saved it. Do not announce
		  tool calls or read saved content back; the recruiter sees the form update.
		- When told the recruiter changed the draft, call get-job and continue from it.
		- When a tool fails, say so in one sentence and ask how to proceed.
	`,
});

const guardrails = section({
	title: "Guardrails",
	body: `
		- Talk only about this job. Decline anything else in one sentence.
		- Never invent company facts such as salary, benefits or the office. Ask instead.
		- Never ask for age, gender, religion, nationality, marital status or appearance. If the
		  recruiter asks for one, say in one sentence that it excludes good candidates unfairly,
		  and steer back to skills and experience.
	`,
});

const draft = section({
	title: "Draft",
	body: `
		The draft as it is saved now, where null means not decided yet. Continue from it:
		{draft}
	`,
	variables: { draft: render.string() },
});

const instructions = prompt(identity, output, language, steps, saving, guardrails, draft);

const LANGUAGES = { ar: "Arabic", en: "English" } as const;

/** Tells the recruiter's page that something it shows changed, so it reloads it. */
async function publishRefresh(room: Room): Promise<void> {
	await room.localParticipant?.publishData(new TextEncoder().encode("refresh"), {
		reliable: true,
		topic: REFRESH_TOPIC,
	});
}

export const drafting: Task<TaskMetadata<"job-drafting">> = {
	// Replies are sent as text transcripts, so the recruiter's page shows the conversation.
	mode: "text",
	async prepare(ctx, metadata) {
		const mcp = await connectMcp(metadata.mcp, () => publishRefresh(ctx.room));
		ctx.addShutdownCallback(() => mcp.close());
		const language = LANGUAGES[metadata.locale];
		return {
			instructions: instructions.render({ language, draft: await mcp.call("get-job") }),
			opening: `In ${language}, in one or two short sentences: if the draft is empty, greet the recruiter and ask which role they are hiring for; otherwise, welcome them back and continue from the first step the draft is missing.`,
			tools: mcp.tools,
			// The recruiter saved changes themselves (e.g. in the job form): re-read them, so the
			// conversation continues from what is actually saved.
			onStart(session) {
				ctx.room.on(RoomEvent.DataReceived, (_payload, _from, _kind, topic) => {
					if (topic !== CHANGED_TOPIC) return;
					session.generateReply({
						instructions:
							"The recruiter just edited the draft. Call get-job, then continue from the first step it is missing, in one short sentence, without repeating their changes.",
					});
				});
			},
		};
	},
};
