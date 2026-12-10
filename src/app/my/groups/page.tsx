// Congregation app — Groups (coming soon). A warm graphic card so the page
// matches the rest of the app until Groups is built; each group will get
// its own picture then, like events (docs/07 § 36).

import { Users } from "lucide-react";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Groups" };

export default function MyGroupsPage() {
	return (
		<main className="flex flex-col gap-6">
			<header>
				<p className="font-bold font-heading text-hc-teal-dark text-xs uppercase tracking-[0.2em]">
					Find your people
				</p>
				<h1 className="font-extrabold font-heading text-3xl tracking-tight">
					Groups
				</h1>
			</header>
			<section className="relative overflow-hidden rounded-3xl p-6 text-hc-deep shadow-xl">
				<span
					aria-hidden="true"
					className="absolute inset-0"
					style={{
						background: "linear-gradient(120deg, #f26b4f 0%, #f5b841 100%)",
					}}
				/>
				<Users
					aria-hidden="true"
					className="-right-6 -bottom-8 absolute size-48 text-white/25"
					strokeWidth={1.5}
				/>
				<div className="relative flex flex-col gap-2">
					<p className="font-bold font-heading text-xs uppercase tracking-widest opacity-80">
						Coming soon
					</p>
					<p className="max-w-xs font-extrabold font-heading text-2xl leading-tight">
						Life is better together.
					</p>
					<p className="max-w-sm text-sm">
						Find a small group, see when it meets, and stay in touch with your
						group, all right here.
					</p>
				</div>
			</section>
		</main>
	);
}
