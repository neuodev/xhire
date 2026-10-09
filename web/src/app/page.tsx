import { Booking } from "@/components/landing/booking";
import { Closing } from "@/components/landing/closing";
import { Footer } from "@/components/landing/footer";
import { Header } from "@/components/landing/header";
import { Hero } from "@/components/landing/hero";
import { Journey } from "@/components/landing/journey";
import { Pricing } from "@/components/landing/pricing";
import { Video } from "@/components/landing/video";

// The landing page, in the video's style and order: the promise, the video, how a job goes from
// its link to an offer, what it costs, the promise once more, and a demo to book.
export default function Home() {
	return (
		<>
			<Header />
			<main>
				<Hero />
				<Video />
				<Journey />
				<Pricing />
				<Closing />
				<Booking />
			</main>
			<Footer />
		</>
	);
}
