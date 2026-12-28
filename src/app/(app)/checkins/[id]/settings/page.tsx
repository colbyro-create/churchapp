// Event settings (docs/07 § 68): name + which dates, headcount groups
// (name, adults/youth/kids/volunteers, chart color, order), who can count
// from the members app (serve teams such as Ushers), archive.

import { ArrowDown, ArrowUp, Printer, Sticker } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { pillLink } from "@/components/big-tabs";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import {
	addCategoryFormAction,
	archiveCheckinEventFormAction,
	moveCategoryFormAction,
	setCounterTeamsFormAction,
	updateCategoryFormAction,
	updateCheckinEventFormAction,
} from "@/modules/attendance/actions";
import { listRooms } from "@/modules/attendance/checkin";
import {
	addRoomFormAction,
	updateRoomFormAction,
} from "@/modules/attendance/checkin-actions";
import { EventForm } from "@/modules/attendance/components/event-form";
import { RoomFields } from "@/modules/attendance/components/room-fields";
import {
	checkinEventChoices,
	getCheckinEvent,
} from "@/modules/attendance/queries";
import { AGE_GROUPS, COLOR_NAMES } from "@/modules/attendance/report";
import { setCheckinStyleFormAction } from "@/modules/attendance/sticker-actions";
import { ConfirmSubmit } from "@/modules/groups/components/confirm-submit";
import {
	Done,
	fieldCls,
	Msg,
} from "@/modules/service-planning/components/plan-ui";

export const metadata: Metadata = { title: "Check-in settings" };
export const dynamic = "force-dynamic";

function Card({
	id,
	title,
	note,
	children,
}: {
	id?: string;
	title: string;
	note?: string;
	children: React.ReactNode;
}) {
	return (
		<section
			id={id}
			className="scroll-mt-24 rounded-2xl border bg-card p-4 sm:p-5"
		>
			<h2 className="font-semibold">{title}</h2>
			{note ? (
				<p className="mb-3 text-muted-foreground text-sm">{note}</p>
			) : (
				<div className="mb-3" />
			)}
			{children}
		</section>
	);
}

const STYLE_CHOICES = [
	{
		value: "printer",
		icon: Printer,
		title: "Printer labels",
		text: "Families check in at the kids desk iPad. Name tags with allergies and a parent pick-up tag print there.",
	},
	{
		value: "stickers",
		icon: Sticker,
		title: "Stickers",
		text: "Parents put a numbered sticker on each child and scan it with their phone. No printer. The sticker number is the pick-up code.",
	},
] as const;

export default async function CheckinSettingsPage({
	params,
	searchParams,
}: {
	params: Promise<{ id: string }>;
	searchParams: Promise<{ msg?: string; done?: string }>;
}) {
	const [{ id }, sp] = await Promise.all([params, searchParams]);
	const user = await getCurrentUser();
	if (!can(user, "attendance.manage")) notFound();
	const [e, choices, rooms] = await Promise.all([
		getCheckinEvent(user, id).catch(() => null),
		checkinEventChoices(user),
		listRooms(user, id),
	]);
	if (!e) notFound();
	const active = e.categories.filter((c) => c.isActive);
	const archived = e.categories.filter((c) => !c.isActive);
	const counterIds = new Set(e.counterTeamIds);

	return (
		<div className="flex flex-col gap-4">
			<Done msg={sp.done} />
			<Msg msg={sp.msg} />
			<Card
				id="style"
				title="How kids check in"
				note="Pick one for this service. You can switch any week. The kids desk works either way, for guests and anyone without a phone."
			>
				<form
					action={setCheckinStyleFormAction}
					className="flex flex-col gap-3"
				>
					<input type="hidden" name="eventId" value={e.id} />
					<div className="grid gap-3 sm:grid-cols-2">
						{STYLE_CHOICES.map((c) => (
							<label
								key={c.value}
								className="flex cursor-pointer gap-3 rounded-2xl border p-4 has-[:checked]:border-primary has-[:checked]:bg-primary/5"
							>
								<input
									type="radio"
									name="style"
									value={c.value}
									defaultChecked={e.checkinStyle === c.value}
									className="mt-1 size-5 shrink-0 accent-[var(--hc-teal,#0197b2)]"
								/>
								<span className="flex flex-col gap-1">
									<span className="flex items-center gap-2 font-semibold text-lg">
										<c.icon className="size-5" aria-hidden="true" />
										{c.title}
									</span>
									<span className="text-muted-foreground text-sm">
										{c.text}
									</span>
								</span>
							</label>
						))}
					</div>
					<div className="flex flex-wrap items-center gap-3">
						<Button type="submit" className="w-fit">
							Save
						</Button>
						<Link href="/checkins/stickers" className={pillLink}>
							Stickers: how it works + test sheet
						</Link>
					</div>
				</form>
			</Card>

			<Card title="Event">
				<EventForm
					id={e.id}
					action={updateCheckinEventFormAction}
					values={e}
					choices={choices}
					submitLabel="Save"
				/>
			</Card>

			<Card
				id="groups"
				title="Headcount groups"
				note="What gets counted — Sanctuary, Kids, Nursery… Each group belongs to adults, youth, kids or volunteers so the “all events” chart can show those together."
			>
				<ul className="flex flex-col gap-2">
					{active.map((c, i) => (
						<li key={c.id} className="rounded-xl border p-3">
							<form
								action={updateCategoryFormAction}
								className="flex flex-wrap items-end gap-2"
							>
								<input type="hidden" name="id" value={c.id} />
								<input type="hidden" name="eventId" value={e.id} />
								<span
									className="mb-2 size-4 shrink-0 rounded"
									style={{ background: `var(--viz-${c.color})` }}
									aria-hidden="true"
								/>
								<label className="flex min-w-40 flex-1 flex-col gap-1 text-xs">
									Name
									<input
										name="name"
										defaultValue={c.name}
										required
										maxLength={80}
										className={fieldCls}
									/>
								</label>
								<label className="flex flex-col gap-1 text-xs">
									Part of
									<select
										name="ageGroup"
										defaultValue={c.ageGroup}
										className={fieldCls}
									>
										{AGE_GROUPS.map((g) => (
											<option key={g.key} value={g.key}>
												{g.label}
											</option>
										))}
									</select>
								</label>
								<label className="flex flex-col gap-1 text-xs">
									Color
									<select
										name="color"
										defaultValue={c.color}
										className={fieldCls}
									>
										{COLOR_NAMES.map((n, k) => (
											<option key={n} value={k + 1}>
												{n}
											</option>
										))}
									</select>
								</label>
								<Button type="submit" size="sm" variant="outline">
									Save
								</Button>
							</form>
							<div className="mt-2 flex flex-wrap items-center gap-2">
								{[
									{ dir: "up", Icon: ArrowUp, off: i === 0 },
									{
										dir: "down",
										Icon: ArrowDown,
										off: i === active.length - 1,
									},
								].map(({ dir, Icon, off }) => (
									<form key={dir} action={moveCategoryFormAction}>
										<input type="hidden" name="id" value={c.id} />
										<input type="hidden" name="eventId" value={e.id} />
										<input type="hidden" name="dir" value={dir} />
										<Button
											type="submit"
											size="sm"
											variant="ghost"
											disabled={off}
											aria-label={`Move ${c.name} ${dir}`}
										>
											<Icon className="size-4" aria-hidden="true" />
										</Button>
									</form>
								))}
								<form action={updateCategoryFormAction} className="ml-auto">
									<input type="hidden" name="id" value={c.id} />
									<input type="hidden" name="eventId" value={e.id} />
									<input type="hidden" name="name" value={c.name} />
									<input type="hidden" name="ageGroup" value={c.ageGroup} />
									<input type="hidden" name="color" value={c.color} />
									<input type="hidden" name="isActive" value="0" />
									<ConfirmSubmit
										message={`Stop counting “${c.name}”? Its past numbers stay in reports.`}
									>
										Stop counting
									</ConfirmSubmit>
								</form>
							</div>
						</li>
					))}
				</ul>
				<form
					action={addCategoryFormAction}
					className="mt-3 flex flex-wrap items-end gap-2"
				>
					<input type="hidden" name="eventId" value={e.id} />
					<label className="flex min-w-40 flex-1 flex-col gap-1 text-xs">
						New group
						<input
							name="name"
							required
							maxLength={80}
							placeholder="Overflow room"
							className={fieldCls}
						/>
					</label>
					<label className="flex flex-col gap-1 text-xs">
						Part of
						<select name="ageGroup" defaultValue="adults" className={fieldCls}>
							{AGE_GROUPS.map((g) => (
								<option key={g.key} value={g.key}>
									{g.label}
								</option>
							))}
						</select>
					</label>
					<Button type="submit" size="sm">
						Add group
					</Button>
				</form>
				{archived.length ? (
					<div className="mt-4">
						<p className="font-medium text-muted-foreground text-xs">
							No longer counted
						</p>
						<ul className="mt-1 flex flex-wrap gap-2">
							{archived.map((c) => (
								<li key={c.id}>
									<form
										action={updateCategoryFormAction}
										className="flex items-center gap-1 rounded-full border px-3 py-1 text-sm"
									>
										<input type="hidden" name="id" value={c.id} />
										<input type="hidden" name="eventId" value={e.id} />
										<input type="hidden" name="name" value={c.name} />
										<input type="hidden" name="ageGroup" value={c.ageGroup} />
										<input type="hidden" name="color" value={c.color} />
										<input type="hidden" name="isActive" value="1" />
										{c.name}
										<button
											type="submit"
											className="text-hc-accent text-xs hover:underline"
										>
											Bring back
										</button>
									</form>
								</li>
							))}
						</ul>
					</div>
				) : null}
			</Card>

			<Card
				id="rooms"
				title="Kids check-in rooms"
				note="Children are suggested a room from their age or school grade (Texas: kindergarten if 5 by Sept 1). Check-ins in a room add to its headcount group automatically."
			>
				<ul className="flex flex-col gap-2">
					{rooms.map((r) => (
						<li
							key={r.id}
							className={`rounded-xl border p-3 ${r.isActive ? "" : "opacity-60"}`}
						>
							<p className="mb-2 text-muted-foreground text-xs">
								{r.ruleText}
								{r.isActive ? "" : " · turned off"}
							</p>
							<form
								action={updateRoomFormAction}
								className="flex flex-col gap-2"
							>
								<input type="hidden" name="eventId" value={e.id} />
								<input type="hidden" name="roomId" value={r.id} />
								<RoomFields
									values={r}
									categories={active}
									fieldCls={fieldCls}
								/>
								<div className="flex gap-2">
									<Button type="submit" size="sm">
										Save room
									</Button>
								</div>
							</form>
							<form action={updateRoomFormAction} className="mt-2">
								<input type="hidden" name="eventId" value={e.id} />
								<input type="hidden" name="roomId" value={r.id} />
								<input
									type="hidden"
									name="isActive"
									value={r.isActive ? "off" : "on"}
								/>
								<Button type="submit" size="sm" variant="ghost">
									{r.isActive ? "Turn off this room" : "Turn this room back on"}
								</Button>
							</form>
						</li>
					))}
				</ul>
				<form
					action={addRoomFormAction}
					className="mt-3 flex flex-col gap-2 rounded-xl border border-dashed p-3"
				>
					<input type="hidden" name="eventId" value={e.id} />
					<p className="font-semibold text-sm">Add a room</p>
					<RoomFields categories={active} fieldCls={fieldCls} />
					<div>
						<Button type="submit" size="sm">
							Add room
						</Button>
					</div>
				</form>
				{rooms.some((r) => r.isActive) ? (
					<Link
						href={`/station/${e.id}`}
						className="mt-3 inline-flex h-12 w-fit items-center rounded-full bg-primary px-6 font-semibold text-base text-primary-foreground hover:bg-primary/90"
					>
						Open the check-in station
					</Link>
				) : null}
			</Card>

			<Card
				id="counters"
				title="Who can count"
				note="People on these serve teams (and their team leaders) see “Headcounts” in the members app under Serving, and can enter numbers for this event. Staff can always count."
			>
				<form
					action={setCounterTeamsFormAction}
					className="flex flex-col gap-3"
				>
					<input type="hidden" name="eventId" value={e.id} />
					<ul className="grid gap-1.5 sm:grid-cols-2">
						{choices.teams.map((t) => (
							<li key={t.id}>
								<label className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm">
									<input
										type="checkbox"
										name="ministryId"
										value={t.id}
										defaultChecked={counterIds.has(t.id)}
									/>
									{t.name}
								</label>
							</li>
						))}
					</ul>
					<p className="text-muted-foreground text-xs">
						{e.counterCount} {e.counterCount === 1 ? "person" : "people"} can
						count now.{" "}
						<Link
							href="/services/teams"
							className="text-hc-accent hover:underline"
						>
							Add people to a team in Services → Teams
						</Link>
						.
					</p>
					<Button type="submit" size="sm" className="w-fit">
						Save
					</Button>
				</form>
			</Card>

			<Card
				title={e.archived ? "Archived" : "Archive"}
				note={
					e.archived
						? "Archived events stay in reports but can't be counted."
						: "Stop counting this event. Its numbers stay in reports."
				}
			>
				<form action={archiveCheckinEventFormAction}>
					<input type="hidden" name="id" value={e.id} />
					<input type="hidden" name="archived" value={e.archived ? "0" : "1"} />
					{e.archived ? (
						<Button type="submit" size="sm" variant="outline">
							Bring it back
						</Button>
					) : (
						<ConfirmSubmit message={`Archive ${e.name}?`} variant="outline">
							Archive event
						</ConfirmSubmit>
					)}
				</form>
			</Card>
		</div>
	);
}
