import { fullName, type SignedIn } from "@xhire/db/schemas";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { readViewer } from "@/auth/session";
import { Contact } from "@/components/contact/form";
import { type ContactForm, NEW_CONTACT } from "@/components/contact/schema";
import { Footer } from "@/components/landing/footer";
import { Header } from "@/components/landing/header";
import { sendMessage } from "@/server/contact";

/** The tab's title: "Contact us | Xhire". */
export async function generateMetadata(): Promise<Metadata> {
	const t = await getTranslations("contact");
	return { title: t("title") };
}

/**
 * Where anyone writes to us: the contact form in the landing page's frame, spaced as its sections
 * are. Only the frame is data-public, so session replays keep the form's text masked, the email
 * that Message sent shows included.
 */
export default async function ContactPage() {
	const viewer = await readViewer();
	return (
		<>
			<div data-public className="contents">
				<Header />
			</div>
			<main className="flex justify-center px-6 py-24">
				<Contact defaults={readDefaults(viewer)} sendMessage={sendMessage} />
			</main>
			<div data-public className="contents">
				<Footer />
			</div>
		</>
	);
}

/**
 * The form's first values: empty, or the account's name and email for someone signed in, the name
 * left empty while they have given none.
 */
function readDefaults(viewer: SignedIn | null): ContactForm {
	if (viewer === null) return NEW_CONTACT;
	const name = fullName(viewer.user);
	if (name === null) return { ...NEW_CONTACT, email: viewer.user.email };
	return { ...NEW_CONTACT, name, email: viewer.user.email };
}
