/**
 * The version of the screening interview's evaluation, which a saved evaluation will record. Bump it with
 * any change to a question, an option, or what is read.
 */
export const VERSION = 1;

/**
 * How long a run waits before reading a screening interview and asking Clef again, after either failed
 * for good, in ms: an hour. A call cannot be held again, so it keeps trying until a fix or Clef's return.
 */
export const EVALUATE_AGAIN_MS = 3_600_000;

/**
 * The questions Clef answers about a screening interview (interview/screening/questions.ts), each option
 * described for Clef, least signal first, then worst to best. None turns on how the candidate speaks, or
 * on anything but what they said about the work (docs/interview/screening/evaluation.md).
 */

/** How real the experience they described is. */
export const EXPERIENCE = {
	unclear: "Too little said about their experience to tell.",
	vague: "Names roles or projects, with nothing of what they did or what came of it.",
	general: "Says what they were responsible for, in general terms, with few results.",
	concrete:
		"Real responsibilities and results: systems, numbers, what changed because of the work.",
};

/** How much of the work they describe was their own. */
export const OWNERSHIP = {
	unclear: "Too little said about the work to tell whose it was.",
	"team-only": "Only what the team did: never what they did themselves.",
	mixed: "Some of it their own, the rest what the team did, without saying who did what.",
	own: "Says clearly what they decided and did themselves, and what others did.",
};

/** How deep their technical answers go. */
export const TECHNICAL_DEPTH = {
	unclear: "Too little said about the technology to tell.",
	surface: "Names tools and technologies, with no reason for choosing them.",
	working: "Explains how they used them, and some of why.",
	deep: "Explains why, what they traded off, and what broke and how they found out.",
};

/** How they judge AI's work. */
export const AI_JUDGEMENT = {
	unclear: "Too little said about AI in their work to tell.",
	none: "Does not use AI in their work, or says nothing of how.",
	uncritical: "Uses AI and takes what it gives, naming no point where they check it.",
	critical: "Uses AI and says where they stop trusting it, and how they check its work.",
};

/** How they work with people. */
export const COLLABORATION = {
	unclear: "Too little said about working with people to tell.",
	evasive: "Avoids the question, or answers only in principles.",
	general: "Says how they work with people in general, with no real case.",
	specific: "Real feedback and real people: what was said, and what they changed because of it.",
};

/** How they worked through the situations they told of. */
export const PROBLEM_SOLVING = {
	unclear: "Too little said about a situation they faced to tell.",
	vague: "Tells of a situation with nothing of how they worked through it.",
	reactive: "Says what they did, one step after another, with little of why.",
	reasoned:
		"Says how they worked through it: what they weighed, why they chose, and what came of it.",
};

/** Whether what they said on the call backs up what their CV claims. */
export const STANDS_BEHIND_CV = {
	unclear: "The call said too little about what the CV claims to tell.",
	contradicted: "What they said goes against what the CV claims.",
	wavered: "Pressed on what the CV claims, they stayed vague or changed their account.",
	"stands-behind":
		"They back up what the CV claims, with detail only someone who did it would know.",
};

/** How directly they answered a question. Weighs nothing at first. */
export const ANSWERED = {
	dodged: "Did not answer what was asked.",
	partly: "Answered part of what was asked, or only in general terms.",
	answered: "Answered what was asked.",
};
