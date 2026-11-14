import { useTranslations } from "next-intl";

import { useFieldError } from "@/components/auth/errors";
import { Field } from "@/components/common/field";
import { Input } from "@/components/common/input";

/**
 * The email's field, as sign-in, sign-up and reset draw it: its error under it once a submit finds
 * it wrong, and marked red as well when the server turned it down (`marked`).
 */
export function EmailField({
	value,
	error,
	marked = false,
	focused,
	onChange,
}: {
	value: string;
	/** The schema's key for what is wrong with it (auth.errors.*); none while it is fine. */
	error: string | undefined;
	marked?: boolean;
	focused: boolean;
	onChange(value: string): void;
}) {
	const t = useTranslations("auth");
	const message = useFieldError();
	return (
		<Field id="email" label={t("email")} error={message(error)}>
			<Input
				id="email"
				type="email"
				autoComplete="email"
				autoFocus={focused}
				value={value}
				onChange={(event) => onChange(event.target.value)}
				placeholder={t("emailSample")}
				aria-invalid={error !== undefined || marked}
			/>
		</Field>
	);
}
