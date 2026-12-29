// Group → Settings (leader app, group.edit): picture, basic info,
// description and public page, tags, when & where, availability.

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { isStorageConfigured } from "@/lib/storage/s3";
import { CHURCH_INFO } from "@/modules/calendar/share/church";
import { deleteGroupFormAction } from "@/modules/groups/actions";
import { ConfirmSubmit } from "@/modules/groups/components/confirm-submit";
import { EventDefaultsCard } from "@/modules/groups/components/event-forms";
import {
	AvailabilityCard,
	BasicsCard,
	MeetingCard,
	PromoteCard,
	type SettingsValues,
	TagsCard,
} from "@/modules/groups/components/group-form";
import { GroupImagePicker } from "@/modules/groups/components/group-image-picker";
import { GroupSessionsPanel } from "@/modules/groups/components/session-ui";
import {
	listGroupTags,
	listGroupTypes,
	loadLeaderGroup,
} from "@/modules/groups/queries";
import { getGroupSessionPanel } from "@/modules/groups/sessions";

export const metadata: Metadata = { title: "Group settings" };
export const dynamic = "force-dynamic";

function Heading({ title, note }: { title: string; note: string }) {
	return (
		<div className="mt-3">
			<h2 className="font-extrabold font-heading text-xl">{title}</h2>
			<p className="text-muted-foreground text-sm">{note}</p>
		</div>
	);
}

export default async function GroupSettingsPage({
	params,
	searchParams,
}: {
	params: Promise<{ id: string }>;
	searchParams: Promise<{ done?: string; error?: string }>;
}) {
	const { id } = await params;
	const { done, error } = await searchParams;
	const user = await getCurrentUser();
	const g = await loadLeaderGroup(user, id);
	if (!g?.canEdit) notFound();
	const [types, tags, sessionPanel] = await Promise.all([
		listGroupTypes(),
		listGroupTags(user),
		getGroupSessionPanel(user, id),
	]);
	// Keep an archived type selectable for a group that still uses it.
	if (g.typeId && !types.some((t) => t.id === g.typeId)) {
		types.push({
			id: g.typeId,
			name: `${g.typeName} (archived)`,
			description: null,
			isActive: false,
		});
	}
	const v: SettingsValues = {
		id: g.id,
		name: g.name,
		groupTypeId: g.typeId ?? "",
		description: g.description ?? "",
		contactEmail: g.contactEmail ?? "",
		showLeaders: g.showLeaders,
		showSchedule: g.showSchedule,
		meetsEvery: g.meetsEvery,
		meetsDay: g.meetsDay,
		meetsStart: g.meetsStart,
		meetsEnd: g.meetsEnd,
		schedule: g.schedule,
		locationType: g.locationType,
		location: g.location,
		address: g.address,
		virtualUrl: g.virtualUrl,
		joinMode: g.joinMode,
		closedMessage: g.closedMessage,
		autoCloseOn: g.autoCloseOn,
		closeAtCount: g.closeAtCount,
		alertAtCount: g.alertAtCount,
		visibility: g.visibility,
		membersConfidential: g.membersConfidential,
	};

	return (
		<div className="flex flex-col gap-4">
			<Heading title="Set up group" note="Name, type and picture." />
			<div className="flex flex-col gap-4">
				<BasicsCard v={v} types={types} />
				<section className="flex flex-col gap-2 rounded-3xl border border-border bg-card p-5">
					<h3 className="font-bold font-heading">Picture</h3>
					{isStorageConfigured() ? (
						<GroupImagePicker groupId={g.id} hasImage={!!g.imageKey} />
					) : (
						<p className="text-muted-foreground text-sm">
							Pictures turn on once file storage is set up. Until then the group
							shows its plain card.
						</p>
					)}
				</section>
			</div>

			<Heading
				title="Promote"
				note="Help people find and learn about the group."
			/>
			<div className="flex flex-col gap-4">
				<PromoteCard v={v} />
				<TagsCard
					groupId={g.id}
					tags={tags}
					selected={g.tags.map((t) => t.id)}
				/>
			</div>
			<MeetingCard v={v} churchAddress={CHURCH_INFO.address} />

			<div id="sessions" className="scroll-mt-24">
				{done || error ? (
					<p
						role={error ? "alert" : "status"}
						className={`mb-3 rounded-2xl p-3 text-sm ${error ? "bg-destructive/10 text-destructive" : "bg-hc-teal/10 text-hc-accent"}`}
					>
						{error ?? done}
					</p>
				) : null}
				<GroupSessionsPanel
					groupId={g.id}
					panel={sessionPanel}
					back={`/groups/${g.id}/settings`}
					canTick
				/>
			</div>

			<Heading
				title="Availability"
				note="Who can find this group and how people join."
			/>
			<AvailabilityCard v={v} />

			<Heading title="Event defaults" note="Make new events quick to set up." />
			<EventDefaultsCard
				groupId={g.id}
				v={{
					reminderDaysBefore: g.reminderDaysBefore,
					askRsvp: g.askRsvp,
					allowGuests: g.allowGuests,
					attendanceReminder: g.attendanceReminder,
				}}
			/>

			{g.canManage ? (
				<form
					id="delete"
					action={deleteGroupFormAction}
					className="mt-4 scroll-mt-24 flex items-center justify-between gap-3 rounded-3xl border border-destructive/30 p-4"
				>
					<input type="hidden" name="groupId" value={g.id} />
					<p className="text-sm">
						Delete this group. It disappears from both apps.
					</p>
					<ConfirmSubmit
						variant="destructive"
						message={`Delete ${g.name}? It disappears from both apps.`}
					>
						Delete group
					</ConfirmSubmit>
				</form>
			) : null}
		</div>
	);
}
