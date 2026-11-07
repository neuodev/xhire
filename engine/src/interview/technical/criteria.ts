/**
 * The questions Clef answers about a technical interview (interview/technical/questions.ts), each option
 * described for Clef, least signal first, then worst to best. None turns on how the candidate speaks, who
 * they are, or which programming language they chose (docs/interview/technical/evaluation.md).
 */

/**
 * The version of the technical interview's evaluation, which a saved evaluation will record. Bump it with
 * any change to a question, an option, or what is read.
 */
export const VERSION = 1;

/** How well they understand what their code does, against what it really does. */
export const UNDERSTANDING = {
	unclear: "Too little said about what the code does to tell.",
	wrong: "What they say the code does contradicts what it really does.",
	partial: "Right about some of what the code does, wrong or vague about the rest.",
	accurate: "What they say the code does matches what it really does, on the inputs asked about.",
};

/** How deliberate the decisions in their code are, as they explain them. */
export const DELIBERATENESS = {
	unclear: "Too little said about the decisions in the code to tell.",
	surface: 'No reason for a decision beyond "it was there", or that a tool chose it.',
	reasoned: "Says why they chose it, but not what came closest or what it costs.",
	deliberate: "Says why they chose it, what came closest, and what it costs.",
};

/** Whether they own what is weak in their code. */
export const RESPONSIBILITY = {
	unclear: "Too little said about what is weak in the code to tell.",
	evasive: "Defends a weakness, or deflects it to a tool or to the time they had.",
	general: "Admits weaknesses in general terms, with no cost or fix.",
	owns: "Names a weakness, what it costs, and how they would fix it.",
};

/** Whether they find where a changed requirement goes in their code. */
export const CHANGE = {
	unclear: "Too little said about the change to tell.",
	lost: "Cannot say where the change goes.",
	partial: "Finds where it goes, but not what it breaks, or the other way round.",
	pinpoints: "Finds where the change goes and what it breaks.",
};

/** How an answer to a review question compares with what its lines really do. Weighs nothing at first. */
export const MATCHES_TRUTH = {
	contradicts: "The answer contradicts what the lines really do.",
	partly: "The answer gets part of it right.",
	matches: "The answer matches what the lines really do.",
};

/** Whether their best solution solves the question. */
export const CORRECTNESS = {
	unclear: "Too little written or said about a solution to tell.",
	wrong: "No solution, or one that fails the statement's examples.",
	partial: "Passes the statement's examples, but misses a case its constraints allow.",
	correct: "Solves every case its constraints allow.",
};

/** How efficient the best solution they reached is, against the reference solution. */
export const EFFICIENCY = {
	unclear: "Too little written or said about a solution to tell.",
	none: "No solution that works.",
	naive: "Only the simplest solution, when a faster or leaner one exists.",
	better: "Beats the simplest solution, but falls short of the reference's complexity.",
	optimal:
		"Matches the reference's complexity, or argues soundly why nothing beats the simplest solution.",
};

/** Whether the complexity they state for each solution matches its code. */
export const COMPLEXITY = {
	unclear: "Too little said about complexity to tell.",
	wrong: "The time or space they state is wrong for their code, or they state none.",
	partly: "Right about one of time and space, or about one solution of two.",
	accurate: "The time and space they state match their code, for every solution.",
};

/** How clearly they explain how a solution works. */
export const EXPLANATION = {
	unclear: "Too little said about how a solution works to tell.",
	muddled: "Their explanation does not follow, or contradicts their code.",
	procedural: "Walks through the steps their code takes, without why it works.",
	clear: "Says why it works, the idea it rests on, with an example.",
};

/** Whether they find the cases a solution could miss. */
export const EDGE_CASES = {
	unclear: "Too little said about the cases a solution could miss to tell.",
	missed: "Misses the cases their solution gets wrong, even once asked.",
	prompted: "Finds them once the interviewer asks.",
	raised: "Brings them up themselves.",
};

/** How much the interviewer's questions steered them to their solution. Weighs nothing at first. */
export const INDEPENDENCE = {
	unclear: "Too little said to tell.",
	led: "Reached it only as the interviewer's questions pointed the way, one step at a time.",
	nudged: "Needed a question or two to get unstuck, then went on by themselves.",
	independent: "Reached it by themselves.",
};
