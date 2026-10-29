"use client";

import type { ComponentProps } from "react";
import { PatternFormat } from "react-number-format";

import { Input } from "@/components/common/input";

type Props = Omit<ComponentProps<"input">, "value" | "onChange" | "type" | "defaultValue"> & {
	value: string;
	/** The number's digits, without its spaces. */
	onChange: (value: string) => void;
	/** For a field that saves itself: true shows a spinner at the end of the number (see Input). */
	saving?: boolean;
	/** For a field that saves itself: true shows a check there once it has just saved. */
	saved?: boolean;
};

/**
 * An Egyptian mobile number as it is written locally, grouped as it is typed: 010 0123 4567.
 * Numbers read left to right in Arabic too.
 */
export function PhoneInput({ value, onChange, ...props }: Props) {
	return (
		<PatternFormat
			{...props}
			customInput={Input}
			format="### #### ####"
			type="tel"
			inputMode="tel"
			dir="ltr"
			value={value}
			valueIsNumericString
			onValueChange={(values) => onChange(values.value)}
		/>
	);
}
