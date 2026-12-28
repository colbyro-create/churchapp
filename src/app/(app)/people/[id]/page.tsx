import { Mail, MessageSquare, Pencil, Phone, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import type { ReactNode } from "react";
import { BackLink } from "@/components/back-link";
import { pillLink } from "@/components/big-tabs";
import { PAGE_TITLE } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { isStorageConfigured } from "@/lib/storage/s3";
import { MoreCard } from "@/modules/custom-fields/components/more-card";
import { getProfileFields } from "@/modules/custom-fields/queries";
import { listPersonResponses } from "@/modules/forms/queries";
import { createHouseholdFormAction } from "@/modules/households/actions";
import {
	ADULT_HOUSEHOLD_ROLES,
	HOUSEHOLD_ROLE_LABEL,
} from "@/modules/households/schema";
import {
	MedicalForm,
	MedicalLine,
} from "@/modules/medical/components/medical-form";
import { canEditMedical, getMedical } from "@/modules/medical/queries";
import { NotesCard } from "@/modules/notes/components/notes-card";
import { listPersonNotes } from "@/modules/notes/queries";
import { DeletePersonButton } from "@/modules/people/components/delete-person-button";
import { statusColor } from "@/modules/people/components/people-rows";
import { PersonAvatar } from "@/modules/people/components/person-avatar";
import { PhotoPicker } from "@/modules/people/components/photo-picker";
import {
	addressLines,
	displayName,
	formatLongDate,
	GENDER_LABEL,
	initials,
	MARITAL_LABEL,
	yearsSince,
} from "@/modules/people/display";
import { resolveProfileEditAccess } from "@/modules/people/edit-access";
import { photoUrl } from "@/modules/people/photo-url";
import { getPerson } from "@/modules/people/queries";
import { mergedInto } from "@/modules/people-merge/queries";
import { Done, Msg } from "@/modules/service-planning/components/plan-ui";
import { TagsCard } from "@/modules/tags/components/tags-card";
import { listTags, listTagsForPerson } from "@/modules/tags/queries";
import { addToWorkflowFormAction } from "@/modules/workflows/actions";
import { listPersonCards, workflowChoices } from "@/modules/workflows/queries";

export const dynamic = "force-dynamic";

function Card({ title, children }: { title: string; children: ReactNode }) {
	return (
		<section className="rounded-2xl border border-border bg-card p-4 sm:p-5">
			<h2 className="mb-3 font-semibold text-muted-foreground text-xs uppercase tracking-wide">
				{title}
			</h2>
			<dl className="grid grid-cols-[minmax(7rem,auto)_1fr] gap-x-4 gap-y-2.5 text-sm">
				{children}
			</dl>
		</section>
	);
}

function Row({ label, children }: { label: string; children: ReactNode }) {
	return (
		<>
			<dt className="text-muted-foreground">{label}</dt>
			<dd className="min-w-0 break-words">
				{children ?? <span className="text-muted-foreground">—</span>}
			</dd>
		</>
	);
}

export default async function PersonDetailPage({
	params,
	searchParams,
}: {
	params: Promise<{ id: string }>;
	searchParams: Promise<{ merged?: string; msg?: string; done?: string }>;
}) {
	const { id } = await params;
	const { merged, msg, done } = await searchParams;
	const user = await getCurrentUser();
	const person = await getPerson(user, id);
	if (!person) {
		// Old links to a merged record go to the record it became.
		const to = await mergedInto(id);
		if (to && to !== id) redirect(`/people/${to}`);
		notFound();
	}
	// Logs a view in the audit trail whenever notes are shown.
	const canApplyTags = can(user, "tags.apply");
	const [notes, photo, editAccess, tags, allTags, custom, forms, cards, wfs] =
		await Promise.all([
			listPersonNotes(user, person.id),
			photoUrl(person.photoKey),
			resolveProfileEditAccess(user, person.id),
			listTagsForPerson(user, person.id),
			canApplyTags ? listTags(user) : Promise.resolve([]),
			getProfileFields(user, person.id),
			listPersonResponses(user, person.id),
			listPersonCards(user, person.id),
			can(user, "workflow.work") ? workflowChoices(user) : Promise.resolve([]),
		]);
	const canChangePhoto = editAccess !== null && isStorageConfigured();
	// Allergies + medical (docs/07 § 73): staff views are audited.
	const [medical, canEditMed] = await Promise.all([
		getMedical(user, person.id),
		canEditMedical(user, person.id),
	]);

	const familyResource = person.household
		? {
				householdId: person.household.id,
				adultPersonIds: person.household.members
					.filter(
						(m) => m.role !== null && ADULT_HOUSEHOLD_ROLES.includes(m.role),
					)
					.map((m) => m.id),
			}
		: null;
	const canFamilyEdit =
		familyResource !== null &&
		can(user, "household.family_edit", familyResource);
	const isChildHere =
		person.household?.members.find((m) => m.id === person.id)?.role === "child";
	const canEdit =
		can(user, "people.update", { id: person.id, userId: person.userId }) ||
		(canFamilyEdit && isChildHere);
	const canDelete = can(user, "people.delete");
	const canManageHousehold = can(user, "household.manage");
	const isSelf = person.userId !== null && person.userId === user.id;
	// Members/volunteers have no directory — send them back home instead.
	const back = can(user, "people.read")
		? { href: "/people", label: "People" }
		: { href: "/", label: "Home" };

	const name = displayName(person);
	const address = addressLines(person);
	const birthday = formatLongDate(person.birthdate);
	const anniversary = formatLongDate(person.anniversary);
	const status = person.membershipStatus?.name;
	const tel = person.phone?.replace(/[^\d+]/g, "");

	return (
		<main className="flex w-full flex-col gap-4">
			<BackLink href={back.href}>{back.label}</BackLink>

			{merged ? (
				<p
					role="status"
					className="rounded-xl bg-hc-teal/15 p-3 text-hc-teal-dark text-sm dark:text-hc-teal"
				>
					Records merged. Everything from the other record is now here.
				</p>
			) : null}

			<header className="flex flex-col items-center gap-3 rounded-2xl border border-border bg-card p-5 text-center sm:flex-row sm:text-left">
				<div className="flex flex-col items-center gap-2">
					<PersonAvatar
						url={photo}
						initials={initials(person)}
						className="size-20 font-bold text-2xl"
					/>
					{canChangePhoto ? (
						<PhotoPicker personId={person.id} hasPhoto={photo !== null} />
					) : null}
				</div>
				<div className="min-w-0 flex-1">
					<h1 className={PAGE_TITLE}>{name}</h1>
					{person.nickname || person.middleName ? (
						<p className="text-muted-foreground text-sm">
							{[person.firstName, person.middleName, person.lastName]
								.filter(Boolean)
								.join(" ")}
						</p>
					) : null}
					<div className="mt-2 flex flex-wrap justify-center gap-1.5 sm:justify-start">
						{status ? (
							<span
								className={`rounded-full px-2.5 py-0.5 font-semibold text-xs ${statusColor(status)}`}
							>
								{status}
							</span>
						) : null}
						{isSelf ? (
							<span className="rounded-full bg-muted px-2.5 py-0.5 font-medium text-xs">
								You
							</span>
						) : null}
					</div>
				</div>
				<div className="flex flex-wrap justify-center gap-2">
					{canEdit ? (
						<Button
							asChild
							size="sm"
							variant="outline"
							className="rounded-full"
						>
							<Link href={`/people/${person.id}/edit`}>
								<Pencil className="size-4" /> Edit
							</Link>
						</Button>
					) : null}
					{can(user, "user.role_change") ? (
						<Button
							asChild
							size="sm"
							variant="outline"
							className="rounded-full"
						>
							<Link href={`/people/${person.id}/permissions`}>
								<ShieldCheck className="size-4" /> Permissions
							</Link>
						</Button>
					) : null}
					{canDelete && !isSelf ? (
						<DeletePersonButton id={person.id} name={name} />
					) : null}
				</div>
			</header>

			{/* Two columns of cards on an iPad / computer (docs/07 § 75). */}
			<div className="grid items-start gap-4 lg:grid-cols-2 [&>*]:min-w-0">
				{!isSelf && (tel || person.email) ? (
					<div className="grid grid-cols-3 gap-2">
						{tel ? (
							<a
								href={`tel:${tel}`}
								className="flex flex-col items-center gap-1 rounded-2xl border border-border bg-card py-3 font-medium text-xs hover:bg-muted/50"
							>
								<Phone className="size-5 text-primary" /> Call
							</a>
						) : null}
						{tel ? (
							<a
								href={`sms:${tel}`}
								className="flex flex-col items-center gap-1 rounded-2xl border border-border bg-card py-3 font-medium text-xs hover:bg-muted/50"
							>
								<MessageSquare className="size-5 text-primary" /> Text
							</a>
						) : null}
						{person.email ? (
							<a
								href={`mailto:${person.email}`}
								className="flex flex-col items-center gap-1 rounded-2xl border border-border bg-card py-3 font-medium text-xs hover:bg-muted/50"
							>
								<Mail className="size-5 text-primary" /> Email
							</a>
						) : null}
					</div>
				) : null}

				<Card title="Contact">
					<Row label="Email">
						{person.email ? (
							<>
								{person.email}
								{person.emailOptOutAt ? (
									<span className="block text-muted-foreground text-xs">
										Turned off church emails (list emails and birthday wishes)
									</span>
								) : null}
							</>
						) : null}
					</Row>
					<Row label="Mobile phone">{person.phone}</Row>
					<Row label="Address">
						{address.length
							? address.map((l) => (
									<span key={l} className="block">
										{l}
									</span>
								))
							: null}
					</Row>
				</Card>

				<Card title="Personal">
					<Row label="Birthday">
						{birthday && person.birthdate
							? `${birthday} (age ${yearsSince(person.birthdate)})`
							: null}
					</Row>
					<Row label="Anniversary">
						{anniversary && person.anniversary
							? `${anniversary} (${yearsSince(person.anniversary)} years)`
							: null}
					</Row>
					<Row label="Gender">
						{person.gender ? GENDER_LABEL[person.gender] : null}
					</Row>
					<Row label="Marital status">
						{person.maritalStatus ? MARITAL_LABEL[person.maritalStatus] : null}
					</Row>
				</Card>

				<Card title="Church">
					<Row label="Status">{status}</Row>
					<Row label="First connected">{formatLongDate(person.joinDate)}</Row>
					<Row label="Profile created">{formatLongDate(person.createdAt)}</Row>
					<Row label="Can sign in">{person.userId ? "Yes" : "No"}</Row>
				</Card>

				{medical ? (
					<section
						id="medical"
						className="scroll-mt-24 rounded-2xl border border-border bg-card p-4 sm:p-5"
					>
						<h2 className="mb-2 font-semibold text-muted-foreground text-xs uppercase tracking-wide">
							Allergies &amp; medical
						</h2>
						<Done msg={done} />
						<Msg msg={msg} />
						<MedicalLine notes={medical} />
						{canEditMed ? (
							<details className="mt-3">
								<summary className="cursor-pointer text-hc-accent text-sm">
									{medical.allergies || medical.medicalNotes ? "Change" : "Add"}
								</summary>
								<div className="mt-3">
									<MedicalForm
										personId={person.id}
										notes={medical}
										returnTo={`/people/${person.id}#medical`}
										firstName={person.nickname || person.firstName}
									/>
								</div>
							</details>
						) : null}
					</section>
				) : null}

				{person.household ? (
					<section className="rounded-2xl border border-border bg-card p-4 sm:p-5">
						<div className="mb-2 flex items-center gap-2">
							<h2 className="flex-1 font-semibold text-muted-foreground text-xs uppercase tracking-wide">
								Household · {person.household.name}
							</h2>
							{canManageHousehold ? (
								<Link
									href={`/households/${person.household.id}`}
									className={`${pillLink}`}
								>
									Manage
								</Link>
							) : canFamilyEdit ? (
								<Link
									href={`/households/${person.household.id}/add-child`}
									className={`${pillLink}`}
								>
									Add a child
								</Link>
							) : null}
						</div>
						<ul className="divide-y divide-border">
							{person.household.members.map((m) => {
								const avatar = (
									<span
										aria-hidden
										className="grid size-8 shrink-0 place-items-center rounded-full bg-primary/15 font-semibold text-primary text-xs"
									>
										{initials(m)}
									</span>
								);
								const role = m.role ? (
									<span className="ml-auto text-muted-foreground text-xs">
										{HOUSEHOLD_ROLE_LABEL[m.role]}
									</span>
								) : null;
								return (
									<li key={m.id}>
										{m.id === person.id ? (
											<span className="flex items-center gap-3 py-2 font-medium text-sm">
												{avatar}
												{displayName(m)}{" "}
												<span className="text-muted-foreground">
													(this profile)
												</span>
												{role}
											</span>
										) : (
											<Link
												href={`/people/${m.id}`}
												className="flex items-center gap-3 py-2 text-sm hover:underline"
											>
												{avatar}
												{displayName(m)}
												{role}
											</Link>
										)}
									</li>
								);
							})}
						</ul>
					</section>
				) : canManageHousehold ? (
					<section className="flex items-center gap-3 rounded-2xl border border-border border-dashed p-4 sm:p-5">
						<p className="flex-1 text-muted-foreground text-sm">
							Not in a household yet.
						</p>
						<form action={createHouseholdFormAction}>
							<input type="hidden" name="personId" value={person.id} />
							<Button
								type="submit"
								size="sm"
								variant="outline"
								className="rounded-full"
							>
								Start a household
							</Button>
						</form>
					</section>
				) : null}
				{custom.fields.length > 0 ? (
					<MoreCard
						personId={person.id}
						fields={custom.fields}
						canEdit={custom.editableIds.length > 0}
					/>
				) : null}
				{tags ? (
					<TagsCard
						personId={person.id}
						tags={tags}
						available={allTags.filter((t) => !tags.some((x) => x.id === t.id))}
						canApply={canApplyTags}
					/>
				) : null}
				{cards ? (
					<Card title="Workflows">
						{cards.length > 0 ? (
							<ul className="flex flex-col gap-1 text-sm">
								{cards.map((c) => (
									<li key={c.id}>
										<Link
											href={`/people/workflows/cards/${c.id}`}
											className="hover:underline"
										>
											{c.workflowName}
										</Link>
										<span className="text-muted-foreground">
											{" "}
											·{" "}
											{c.status === "active"
												? (c.stepName ?? "")
												: c.status === "completed"
													? "Finished"
													: "Removed"}
											{c.status === "active" && c.due === "overdue"
												? " · overdue"
												: ""}
										</span>
									</li>
								))}
							</ul>
						) : null}
						{wfs.length > 0 ? (
							<form
								action={addToWorkflowFormAction}
								className="mt-3 flex flex-wrap gap-2"
							>
								<input type="hidden" name="personId" value={person.id} />
								<input
									type="hidden"
									name="back"
									value={`/people/${person.id}`}
								/>
								<select
									name="workflowId"
									aria-label="Workflow"
									className="h-11 min-w-0 flex-1 rounded-md border border-input bg-background px-3 text-base"
								>
									{wfs.map((w) => (
										<option key={w.id} value={w.id}>
											{w.name}
										</option>
									))}
								</select>
								<Button type="submit" size="sm" variant="outline">
									Add to workflow
								</Button>
							</form>
						) : cards.length === 0 ? (
							<p className="text-muted-foreground text-sm">No workflows yet.</p>
						) : null}
					</Card>
				) : null}
				{forms.length > 0 ? (
					<Card title="Forms">
						<ul className="flex flex-col gap-1 text-sm">
							{forms.map((f) => (
								<li key={f.id}>
									<Link
										href={`/people/forms/${f.formId}/responses/${f.id}`}
										className="hover:underline"
									>
										{f.title}
									</Link>
									<span className="text-muted-foreground">
										{" "}
										·{" "}
										{f.createdAt.toLocaleDateString("en-US", {
											month: "short",
											day: "numeric",
											year: "numeric",
											timeZone: "America/Chicago",
										})}
										{f.status === "new" ? " · New" : ""}
									</span>
								</li>
							))}
						</ul>
					</Card>
				) : null}
				{notes ? <NotesCard personId={person.id} view={notes} /> : null}
			</div>
		</main>
	);
}
