import { Closing } from "@/components/landing/closing";
import { Film } from "@/components/landing/film";
import { Footer } from "@/components/landing/footer";
import { Header } from "@/components/landing/header";
import { Hero } from "@/components/landing/hero";
import { Journey } from "@/components/landing/journey";
import { Pricing } from "@/components/landing/pricing";

// The landing page, in the film's style and order: the promise, the film, how a job goes from
// its link to an offer, what it costs, and the promise once more.
export default function Home() {
	return (
		<>
			<Header />
			<main>
				<Hero />
				<Film />
				<Journey />
				<Pricing />
				<Closing />
			</main>
			<Footer />
		</>
	);
}
