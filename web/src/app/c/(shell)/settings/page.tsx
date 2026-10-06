import { requireCandidate } from "@/auth/candidate";
import { Preferences } from "@/components/preferences";

// The candidate's settings: the platform's language and theme. Their profile comes with
// onboarding; their account (name, email, password) is in the user menu.
export default async function SettingsPage() {
	await requireCandidate();
	return <Preferences />;
}
