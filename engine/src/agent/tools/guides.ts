import { z } from "zod";

import { GUIDE_TOPICS, GUIDES } from "@/agent/guides";
import { tool } from "@/agent/tools/tool";

/** Every topic and when to read it, as the model is told: "job-drafting (creating a job, …)". */
const TOPICS = GUIDE_TOPICS.map((topic) => `${topic} (${GUIDES[topic].when})`).join("; ");

export const getGuide = tool({
	name: "get-guide",
	description: `Read how to do a task well, before you start it. Topics: ${TOPICS}.`,
	input: z.strictObject({ topic: z.enum(GUIDE_TOPICS) }),
	run: async (_context, { topic }) => ({ output: GUIDES[topic].text }),
});
