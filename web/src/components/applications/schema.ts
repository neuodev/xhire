import { westernDigits } from "@xhire/common";
import { MAX_MONTHLY_SALARY, type Salary } from "@xhire/db/schemas";
import { z } from "zod";

/**
 * What can be wrong with the salary typed, as the key of its message
 * (posting.apply.salary.errors.*).
 */
const SalaryErrorSchema = z.enum(["required", "amount", "order"]);

export type SalaryError = z.infer<typeof SalaryErrorSchema>;

const error = (key: SalaryError) => ({ message: key });

/**
 * One end as typed, read as whole pounds: "20000", "20,000", "٢٠٬٠٠٠" and " 20 000 " all give
 * 20000. Empty is "required"; "0", "20000.5", "20k" and above MAX_MONTHLY_SALARY are "amount".
 */
const AmountField = z
	.string()
	.transform((typed) => westernDigits(typed).replace(/[\s,٬]/g, ""))
	.pipe(
		z
			.string()
			.min(1, error("required"))
			.regex(/^\d+$/, error("amount"))
			.transform(Number)
			.pipe(z.number().min(1, error("amount")).max(MAX_MONTHLY_SALARY, error("amount"))),
	);

/** Both ends as typed. Their order is checked only once both are amounts, and reported on max. */
const SalaryFormSchema = z
	.strictObject({ min: AmountField, max: AmountField })
	.refine(({ min, max }) => max >= min, { path: ["max"], ...error("order") });

export type SalaryForm = z.input<typeof SalaryFormSchema>;

export type SalaryErrors = { min?: SalaryError; max?: SalaryError };

/**
 * The salary typed, as the Salary the server takes, or what is wrong with each input:
 *   { min: "20,000", max: "٣٠٠٠٠" } gives { salary: { salaryMin: 20000, salaryMax: 30000 } };
 *   { min: "", max: "100" } gives { errors: { min: "required" } };
 *   { min: "30000", max: "20000" } gives { errors: { max: "order" } }.
 */
export function readSalary(form: SalaryForm): { salary: Salary } | { errors: SalaryErrors } {
	const result = SalaryFormSchema.safeParse(form);
	if (result.success) return { salary: { salaryMin: result.data.min, salaryMax: result.data.max } };
	const { fieldErrors } = z.flattenError(result.error);
	return { errors: { min: firstError(fieldErrors.min), max: firstError(fieldErrors.max) } };
}

/** An input's first error, if any. */
function firstError(messages: string[] | undefined): SalaryError | undefined {
	const parsed = SalaryErrorSchema.safeParse(messages?.at(0));
	if (!parsed.success) return undefined;
	return parsed.data;
}
