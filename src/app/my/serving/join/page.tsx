// Congregation app — Join a team (docs/07 § 61, look § 88): every team as a
// card with its icon or logo, what it does, who leads it, and Ask to join.
// The request goes to that team's leaders, who accept or decline.

import type { Metadata } from "next";
import { ServingIcon } from "@/components/brand/tab-icons";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { signedImageUrls } from "@/lib/storage/image-url";
import {
	HouseholdPicker,
	type PickPerson,
} from "@/modules/congregation/components/household-picker";
import { Notices } from "@/modules/congregation/components/notices";
import {
	ServingHeader,
	ServingTabs,
} from "@/modules/congregation/components/serving-tabs";
import { MyNameFields } from "@/modules/people/components/my-name-fields";
import { familyFor } from "@/modules/registrations/family";
import { TeamBadge } from "@/modules/scheduling/components/team-badge";
import { NOTE_MAX, teamJoinState } from "@/modules/scheduling/request-rules";
import {
	requestToServeAsNewPersonFormAction,
	requestToServeFormAction,
	withdrawServeRequestFormAction,
} from "@/modules/scheduling/requests-actions";
import {
	getMyServeOverview,
	type JoinableTeam,
} from "@/modules/scheduling/requests-queries";
import { leaderTeams } from "@/modules/scheduling/team-queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Join a serve team" };

const here = "/my/serving/join";

const pill =
	"inline-flex h-11 shrink-0 items-center rounded-full px-5 font-semibold text-base";

function ledBy(names: string[]): string | null {
	if (!names.length) return null;
	if (names.length === 1) return `Led by ${names[0]}`;
	if (names.length === 2) return `Led by ${names[0]} & ${names[1]}`;
	return `Led by ${names[0]}, ${names[1]} & others`;
}

type NewPerson = { firstName: string; lastName: string } | null;

/** The request form's extras: whose name (no record yet) and a note. */
function AskExtras({
	t,
	newPerson,
	family,
}: {
	t: JoinableTeam;
	newPerson: NewPerson;
	family: PickPerson[];
}) {
	return (
		<>
			{family.length > 1 ? (
				<>
					<input type="hidden" name="pickedFamily" value="1" />
					<HouseholdPicker legend="Who's asking to serve?" people={family} />
				</>
			) : null}
			{newPerson ? (
				<MyNameFields
					firstName={newPerson.firstName}
					lastName={newPerson.lastName}
					verb="Asking"
				/>
			) : null}
			<details className="text-sm">
				<summary className="cursor-pointer text-muted-foreground">
					Add a note for the leaders (optional)
				</summary>
				<textarea
					id={`note-${t.id}`}
					name="note"
					rows={2}
					maxLength={NOTE_MAX}
					aria-label="Note for the leaders"
					placeholder="e.g. I helped with kids at my last church."
					className="mt-2 w-full rounded-xl border border-input bg-background px-3 py-2 text-foreground text-sm"
				/>
			</details>
		</>
	);
}

function TeamCard({
	t,
	logo,
	canAsk,
	newPerson,
	family,
	open = false,
}: {
	t: JoinableTeam;
	logo: string | null;
	canAsk: boolean;
	/** Opened from an invite link (docs/07 § 111). */
	open?: boolean;
	newPerson: NewPerson;
	family: PickPerson[];
}) {
	const action = newPerson
		? requestToServeAsNewPersonFormAction
		: requestToServeFormAction;
	const state = teamJoinState(t.positions.map((p) => p.state));
	const askable = t.positions.filter((p) => p.state === "can_ask");
	const waiting = t.positions.filter((p) => p.state === "pending");
	const led = ledBy(t.leaders);
	// People can't ask here: talk to a leader instead (docs/07 § 107).
	const askHere = canAsk && t.acceptsRequests;
	// One tap only when there's nothing to fill in. Name boxes that still
	// need typing fold behind the button, like on every other card.
	const nameToType =
		!!newPerson && !(newPerson.firstName.trim() && newPerson.lastName.trim());
	const oneTap =
		askHere && state === "can_ask" && askable.length === 1 && !nameToType;
	const header = (
		<div className="flex items-start gap-4">
			<TeamBadge team={t} imageUrl={logo} size={54} />
			<div className="min-w-0 flex-1">
				<h2 className="font-bold font-heading text-lg leading-tight">
					{t.name}
				</h2>
				{t.description ? (
					<p className="text-muted-foreground text-sm">{t.description}</p>
				) : null}
			</div>
		</div>
	);
	if (oneTap) {
		// One spot to ask for: the button sends the request straight away.
		return (
			<section
				id={`team-${t.id}`}
				className={`hc-card flex flex-col gap-3 p-4 ${open ? "ring-2 ring-hc-teal" : ""}`}
			>
				{header}
				<form action={action} className="flex flex-col gap-3">
					<input type="hidden" name="back" value={here} />
					<input type="hidden" name="positionId" value={askable[0].id} />
					{family.length > 1 ? (
						// A family to pick from: who first, then the button.
						<>
							<span className="text-muted-foreground text-sm">{led}</span>
							<AskExtras t={t} newPerson={newPerson} family={family} />
							<Button type="submit" className="self-start">
								Ask to join
							</Button>
						</>
					) : (
						<>
							<div className="flex flex-wrap items-center justify-between gap-2">
								<span className="text-muted-foreground text-sm">{led}</span>
								<Button type="submit">Ask to join</Button>
							</div>
							<AskExtras t={t} newPerson={newPerson} family={family} />
						</>
					)}
				</form>
			</section>
		);
	}
	return (
		<section
			id={`team-${t.id}`}
			className={`hc-card flex flex-col gap-3 p-4 ${open ? "ring-2 ring-hc-teal" : ""}`}
		>
			{header}
			<details className="group" open={open || undefined}>
				<summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 [&::-webkit-details-marker]:hidden">
					<span className="text-muted-foreground text-sm">{led}</span>
					{state === "pending" ? (
						<span className={`${pill} border border-border`}>Requested ✓</span>
					) : state === "full" ? (
						<span className={`${pill} bg-hc-sage/15 text-hc-sage`}>
							On the team ✓
						</span>
					) : state === "on_team" ? (
						<span className={`${pill} border border-border`}>
							On the team ✓
						</span>
					) : askHere ? (
						<span
							className={`${pill} bg-hc-teal-dark text-white group-open:hidden`}
						>
							Ask to join
						</span>
					) : canAsk ? (
						<span className="text-muted-foreground text-sm">
							Talk to a leader to join
						</span>
					) : null}
				</summary>
				<div className="mt-3 flex flex-col gap-3 border-border border-t pt-3">
					{waiting.map((p) => (
						<div key={p.id} className="flex items-center gap-2 text-sm">
							<span className="flex-1">
								You asked to serve as <b>{p.name}</b>. A leader will get back to
								you.
							</span>
							{p.requestId ? (
								<form action={withdrawServeRequestFormAction}>
									<input type="hidden" name="id" value={p.requestId} />
									<input type="hidden" name="back" value={here} />
									<Button type="submit" variant="ghost" size="sm">
										Withdraw
									</Button>
								</form>
							) : null}
						</div>
					))}
					{askable.length && askHere ? (
						<form action={action} className="flex flex-col gap-3">
							<input type="hidden" name="back" value={here} />
							{askable.length === 1 ? (
								<input type="hidden" name="positionId" value={askable[0].id} />
							) : (
								<fieldset className="flex flex-col gap-2">
									<legend className="mb-1 font-semibold text-sm">
										{state === "can_ask"
											? "Where would you like to help?"
											: "Ask for another spot"}
									</legend>
									<div className="flex flex-wrap gap-2">
										{askable.map((p, i) => (
											<label
												key={p.id}
												className="cursor-pointer rounded-full border border-border px-4 py-2 text-sm has-[:checked]:border-hc-teal has-[:checked]:bg-hc-teal/10 has-[:checked]:font-semibold"
											>
												<input
													type="radio"
													name="positionId"
													value={p.id}
													defaultChecked={i === 0}
													className="sr-only"
												/>
												{p.name}
											</label>
										))}
									</div>
								</fieldset>
							)}
							<AskExtras t={t} newPerson={newPerson} family={family} />
							<Button type="submit" className="self-start">
								{askable.length === 1
									? `Ask to join${state === "on_team" ? ` as ${askable[0].name}` : ""}`
									: "Send request"}
							</Button>
						</form>
					) : null}
					{state === "full" ? (
						<p className="text-muted-foreground text-sm">
							You're on every part of this team. Thank you!
						</p>
					) : null}
				</div>
			</details>
		</section>
	);
}

export default async function JoinServeTeamPage({
	searchParams,
}: {
	searchParams: Promise<{ msg?: string; done?: string; team?: string }>;
}) {
	const user = await getCurrentUser();
	const sp = await searchParams;
	const invited = sp.team ?? null;
	const led = await leaderTeams(user);
	const top = (
		<>
			<ServingHeader sub="Find a team that fits you. Its leaders will get back to you." />
			<ServingTabs active="join" leaders={led.length > 0} />
		</>
	);
	const newPerson: NewPerson =
		!user.personId && can(user, "people.create_self")
			? { firstName: user.firstName, lastName: user.lastName }
			: null;
	if (!can(user, "serve.self") && !newPerson) {
		return (
			<main className="flex flex-col gap-5">
				{top}
				<p className="hc-card p-4 text-sm">
					Your account isn't linked to a church record yet. Ask the church
					office to connect it.
				</p>
			</main>
		);
	}
	const [o, fam] = await Promise.all([
		getMyServeOverview(user),
		familyFor(user.personId),
	]);
	// Grown-ups may ask for other adults in their household (docs/07 § 92);
	// children are added by a team leader.
	const family: PickPerson[] = fam.map((f) => ({
		id: f.id,
		name: f.name,
		isSelf: f.isSelf,
		isChild: f.isChild,
		blocked: f.isChild ? "Under 18 — a team leader adds them" : null,
	}));
	const logos = await signedImageUrls(o.teams.map((t) => t.iconImageKey));
	// From an invite link: that team first, opened.
	const teams = invited
		? [
				...o.teams.filter((t) => t.id === invited),
				...o.teams.filter((t) => t.id !== invited),
			]
		: o.teams;
	return (
		<main className="flex flex-col gap-5">
			{top}
			<Notices done={sp.done} msg={sp.msg} />
			{!o.canAsk ? (
				<p className="hc-card p-4 text-sm">
					Signing up in the app is for adults. If you'd like to serve, ask a
					team leader — they can add you.
				</p>
			) : null}
			{o.teams.length === 0 ? (
				<div className="hc-card flex flex-col items-center gap-3 px-6 py-12 text-center">
					<ServingIcon className="size-8 text-hc-teal" />
					<p className="font-bold font-heading">No teams to join right now</p>
					<p className="max-w-sm text-muted-foreground text-sm">
						Check back soon, or let the church office know you'd like to serve.
					</p>
				</div>
			) : (
				<div className="grid gap-4 md:grid-cols-2">
					{teams.map((t) => (
						<TeamCard
							key={t.id}
							open={t.id === invited}
							t={t}
							logo={t.iconImageKey ? (logos.get(t.iconImageKey) ?? null) : null}
							canAsk={o.canAsk}
							newPerson={newPerson}
							family={family}
						/>
					))}
				</div>
			)}
		</main>
	);
}
