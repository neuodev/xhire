/** The code that confirms a new browser, after the password. */
import { CODE_PREVIEW, CodeEmail, type CodeProps, codeSubject } from "@/components/code";
import type { Template } from "@/templates";

/**
 * Says the code signs in on a new browser, then the code, then when it expires (CodeEmail):
 *   "Your sign-in code" · "Enter this code to sign in on a new browser." · 048 213
 */
export default function Login(props: CodeProps) {
	return <CodeEmail purpose="login" {...props} />;
}

/** What `pnpm email dev` previews it with. */
Login.PreviewProps = CODE_PREVIEW;

/** {@link Login} with its subject, for `renderEmail`. */
export const login: Template<CodeProps> = {
	subject: codeSubject("login"),
	body: (props) => <Login {...props} />,
};
