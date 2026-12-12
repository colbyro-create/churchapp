// Station: first-time family (docs/07 § 69). Makes Visitor records for a
// grown-up and their children, then goes straight to check-in.
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { getStation } from "@/modules/attendance/checkin";
import { addFamilyFormAction } from "@/modules/attendance/checkin-actions";
import { NewFamilyKids } from "@/modules/attendance/components/new-family-kids";
import { Msg } from "@/modules/service-planning/components/plan-ui";

const input = "h-12 w-full rounded-xl border bg-background px-3 text-base";

export default async function StationNewFamilyPage({
	params,
	searchParams,
}: {
	params: Promise<{ eventId: string }>;
	searchParams: Promise<{ msg?: string }>;
}) {
	const [{ eventId }, sp] = await Promise.all([params, searchParams]);
	const user = await getCurrentUser();
	await getStation(user, eventId);
	return (
		<div className="flex max-w-2xl flex-col gap-4">
			<Link
				href={`/station/${eventId}`}
				className="text-muted-foreground text-sm underline"
			>
				← Back
			</Link>
			<div>
				<h1 className="font-bold font-heading text-2xl">Welcome! New family</h1>
				<p className="text-muted-foreground text-sm">
					We'll save just enough to check the kids in and reach you at pick-up.
				</p>
			</div>
			<Msg msg={sp.msg} />
			<form action={addFamilyFormAction} className="flex flex-col gap-4">
				<input type="hidden" name="eventId" value={eventId} />
				<fieldset className="flex flex-col gap-3 rounded-2xl border bg-card p-4">
					<legend className="px-1 font-semibold">Parent or guardian</legend>
					<div className="grid gap-3 sm:grid-cols-2">
						<label className="flex flex-col gap-1 text-sm">
							First name
							<input
								name="parentFirst"
								required
								maxLength={60}
								autoComplete="off"
								className={input}
							/>
						</label>
						<label className="flex flex-col gap-1 text-sm">
							Last name
							<input
								name="parentLast"
								required
								maxLength={60}
								autoComplete="off"
								className={input}
							/>
						</label>
					</div>
					<label className="flex flex-col gap-1 text-sm">
						Mobile phone
						<input
							name="phone"
							type="tel"
							required
							maxLength={30}
							autoComplete="off"
							placeholder="(979) 555-1234"
							className={input}
						/>
					</label>
				</fieldset>
				<NewFamilyKids />
				<button
					type="submit"
					className="h-14 rounded-2xl bg-primary font-bold text-lg text-primary-foreground"
				>
					Save and check in
				</button>
			</form>
		</div>
	);
}
