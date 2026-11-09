import { z } from "zod";

import { GUIDE_BY_TOPIC, GUIDE_TOPICS } from "@/agent/guides";
import { tool } from "@/agent/tools/tool";

/** Every topic and when to read it, as the model is told: "job-drafting (creating a job, …)". */
const TOPICS = GUIDE_TOPICS.map((topic) => `${topic} (${GUIDE_BY_TOPIC[topic].when})`).join("; ");

export const getGuide = tool({
	name: "get-guide",
	description: `Read how to do a task well, before you start it. Topics: ${TOPICS}.`,
	input: z.strictObject({ topic: z.enum(GUIDE_TOPICS) }),
	run: async (_context, { topic }) => ({ output: GUIDE_BY_TOPIC[topic].text }),
});
