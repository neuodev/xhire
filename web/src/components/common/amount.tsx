"use client";

import { westernDigits } from "@xhire/common";
import type { ComponentProps } from "react";
import {
	type ChangeMeta,
	NumberFormatBase,
	type NumericFormatProps,
	removeNumericFormat,
	useNumericFormat,
} from "react-number-format";

import { Input } from "@/components/common/input";

type Props = Omit<ComponentProps<"input">, "value" | "onChange" | "type" | "defaultValue"> & {
	// The amount's digits, without its commas: "20000".
	value: string;
	onChange: (value: string) => void;
};

// A whole, positive amount, grouped as it is typed: 20000 shows "20,000". Digits typed on an
// Arabic keyboard become Western ones, so "٢٠٠٠٠" shows "20,000" too.
export function AmountInput({ value, onChange, ...props }: Props) {
	const numeric: NumericFormatProps<ComponentProps<typeof Input>> = {
		...props,
		customInput: Input,
		inputMode: "numeric",
		thousandSeparator: ",",
		decimalScale: 0,
		allowNegative: false,
		value,
		valueIsNumericString: true,
		onValueChange: (values) => onChange(values.value),
	};
	return (
		<NumberFormatBase
			{...useNumericFormat(numeric)}
			removeFormatting={(typed, change) =>
				removeNumericFormat(westernDigits(typed), change ?? whole(typed), numeric)
			}
		/>
	);
}

// The change when the library has none to give (a value set, not typed): all of it is new, as
// the library itself assumes.
function whole(typed: string): ChangeMeta {
	return { from: { start: 0, end: 0 }, to: { start: 0, end: typed.length }, lastValue: "" };
}
