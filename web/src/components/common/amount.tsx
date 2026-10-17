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
	/** The amount's digits, without its commas: "20000". */
	value: string;
	onChange: (value: string) => void;
};

/**
 * A whole, positive amount, grouped as it is typed: 20000 shows "20,000". A fraction never
 * gets in: "." is refused as it is typed, and pasting "20000.5" keeps "20,000". Digits typed on
 * an Arabic keyboard become Western ones, so "٢٠٠٠٠" shows "20,000" and "٢٠٠٠٠٫٥" "20,000".
 */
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
				removeNumericFormat(western(typed), change ?? whole(typed), numeric)
			}
			isValidInputCharacter={isDigit}
			isCharacterSame={isSameDigit}
		/>
	);
}

/** Western digits, the only characters an amount keeps. */
const DIGIT = /^[0-9]$/u;

/** Whether a typed character is a digit, Western or Arabic: "5" and "٥" are, "," is not. */
function isDigit(char: string): boolean {
	return DIGIT.test(western(char));
}

/**
 * Whether a character of the text as typed is the one at a place in the text as formatted, so
 * the caret keeps its place once commas go in. An Arabic digit is the Western one it becomes:
 * typing "٥٠٠٠" formats as "5,000", its "٠" being that "0", and the caret stays at the end.
 * Without this the library matches "٠" to nothing, and the caret lands before the last digit:
 * "5,00|0".
 */
function isSameDigit({
	currentValue,
	formattedValue,
	currentValueIndex,
	formattedValueIndex,
}: {
	currentValue: string;
	formattedValue: string;
	currentValueIndex: number;
	formattedValueIndex: number;
}): boolean {
	return (
		western(currentValue).charAt(currentValueIndex) === formattedValue.charAt(formattedValueIndex)
	);
}

/**
 * Arabic digits and decimal mark as Western ones, one character for one so the caret stays
 * put: "٢٠٠٠٠٫٥" reads "20000.5", whose fraction the format then drops. Left as "٫", the mark
 * would vanish with the other unknown characters and the fraction join the amount: 200005.
 */
function western(typed: string): string {
	return westernDigits(typed).replaceAll("٫", ".");
}

/**
 * The change when the library has none to give (a value set, not typed): all of it is new, as
 * the library itself assumes.
 */
function whole(typed: string): ChangeMeta {
	return { from: { start: 0, end: 0 }, to: { start: 0, end: typed.length }, lastValue: "" };
}
