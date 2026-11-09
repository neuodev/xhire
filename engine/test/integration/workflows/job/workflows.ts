import { condition, setDefaultSignalHandler } from "@temporalio/workflow";

/**
 * What the job workflow's tests run: the real job workflow, beside a stand-in for the application
 * workflow, which would otherwise read CVs and call paid models. The job's signals really reach it, and
 * the tests read them from its history.
 */

export { job } from "@/workflows/job";

/** Takes every signal and does nothing, until the test ends it. */
export async function application(): Promise<void> {
	setDefaultSignalHandler(() => {});
	await condition(() => false);
}
