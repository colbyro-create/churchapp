// Congregation app — how often you'd like to serve (docs/07 § 60–61).
// Leaders see a warning past it; "Fill open spots" never goes past it.
import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { Notices } from "@/modules/congregation/components/notices";
import { FREQUENCY_CHOICES, frequencyLabel } from "@/modules/scheduling/fill";
import { setMyServingFrequencyFormAction } from "@/modules/scheduling/requests-actions";
import { getMyServingFrequency } from "@/modules/scheduling/requests-queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "How often I serve" };

export default async function MyServingFrequencyPage({
	searchParams,
}: {
	searchParams: Promise<{ msg?: string; done?: string }>;
}) {
	const user = await getCurrentUser();
	const sp = await searchParams;
	const current = await getMyServingFrequency(user);
	return (
		<main className="flex flex-col gap-5">
			<Link
				href="/my/serving"
				className="text-muted-foreground text-sm hover:underline"
			>
				← Serving
			</Link>
			<header>
				<h1 className="font-extrabold font-heading text-3xl tracking-tight">
					How often I serve
				</h1>
				<p className="text-muted-foreground text-sm">
					Team leaders try not to schedule you more than this in a month.
				</p>
			</header>
			<Notices done={sp.done} msg={sp.msg} />
			{!can(user, "serve.self") ? (
				<p className="hc-card p-4 text-sm">
					Your account isn't linked to a church record yet. Ask the church
					office to connect it.
				</p>
			) : (
				<form
					action={setMyServingFrequencyFormAction}
					className="hc-card flex flex-col gap-1 p-2"
				>
					<input type="hidden" name="back" value="/my/serving/preferences" />
					<fieldset className="flex flex-col">
						<legend className="sr-only">How often</legend>
						{FREQUENCY_CHOICES.map((n) => (
							<label
								key={n ?? "none"}
								className="flex min-h-12 items-center gap-3 rounded-xl px-3 text-base has-checked:bg-hc-teal/10"
							>
								<input
									type="radio"
									name="maxPerMonth"
									value={n ?? ""}
									defaultChecked={n === current}
									className="size-5 accent-hc-teal"
								/>
								{n === null ? "As often as needed" : frequencyLabel(n)}
							</label>
						))}
					</fieldset>
					<Button type="submit" className="m-2 rounded-xl">
						Save
					</Button>
				</form>
			)}
		</main>
	);
}
