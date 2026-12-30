// Shared profile form for "New person" and "Edit". Server component.
//
// mode "full" — People editors: every field, including church-side ones.
// mode "own"  — someone editing their own profile: personal fields only
//               (the server ignores anything else; see _updatePerson).

import Link from "next/link";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
	dateInputValue,
	GENDER_LABEL,
	MARITAL_LABEL,
} from "@/modules/people/display";
import { GENDER_CHOICES, MARITAL_STATUSES } from "@/modules/people/schema";

export type PersonFormValues = {
	id?: string;
	firstName?: string;
	middleName?: string | null;
	nickname?: string | null;
	lastName?: string;
	email?: string | null;
	phone?: string | null;
	birthdate?: Date | null;
	gender?: string | null;
	maritalStatus?: string | null;
	anniversary?: Date | null;
	addressLine1?: string | null;
	addressLine2?: string | null;
	city?: string | null;
	state?: string | null;
	postalCode?: string | null;
	campusId?: string;
	membershipStatusId?: string | null;
	joinDate?: Date | null;
};

const selectClass =
	"h-11 w-full rounded-xl border border-input bg-transparent px-3 text-base focus-visible:border-ring focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50";
const inputClass = "h-10 rounded-xl";

function Field({
	id,
	label,
	hint,
	children,
	className = "",
}: {
	id: string;
	label: string;
	hint?: string;
	children: ReactNode;
	className?: string;
}) {
	return (
		<div className={`flex flex-col gap-1.5 ${className}`}>
			<label htmlFor={id} className="font-medium text-sm">
				{label}
			</label>
			{children}
			{hint ? <p className="text-muted-foreground text-xs">{hint}</p> : null}
		</div>
	);
}

function Section({ title, children }: { title: string; children: ReactNode }) {
	return (
		<fieldset className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-4 sm:p-5">
			<legend className="px-1 font-semibold text-muted-foreground text-xs uppercase tracking-wide">
				{title}
			</legend>
			{children}
		</fieldset>
	);
}

export function PersonForm({
	mode,
	action,
	values = {},
	campuses,
	statuses,
	submitLabel,
	cancelHref,
	cancelLabel = "Cancel",
	returnTo,
	errorTo,
}: {
	mode: "full" | "own";
	action: (formData: FormData) => Promise<void>;
	values?: PersonFormValues;
	campuses: Array<{ id: string; name: string; isActive: boolean }>;
	statuses: Array<{ id: string; name: string }>;
	submitLabel: string;
	cancelHref: string;
	/** Words on the cancel link (default "Cancel"). */
	cancelLabel?: string;
	/** Congregation app page to go back to after saving (/my/…). */
	returnTo?: string;
	/** Members app: where a failed save comes back to (with ?error=). */
	errorTo?: string;
}) {
	const v = values;
	const showCampusPicker = mode === "full" && campuses.length > 1;
	return (
		<form action={action} className="flex flex-col gap-5">
			{v.id ? <input type="hidden" name="id" value={v.id} /> : null}
			{returnTo ? (
				<input type="hidden" name="returnTo" value={returnTo} />
			) : null}
			{errorTo ? <input type="hidden" name="errorTo" value={errorTo} /> : null}
			{mode === "full" && !showCampusPicker ? (
				<input
					type="hidden"
					name="campusId"
					value={v.campusId ?? campuses[0]?.id ?? ""}
				/>
			) : null}

			<Section title="Name">
				<div className="grid gap-4 sm:grid-cols-2">
					<Field id="p-first" label="First name">
						<Input
							id="p-first"
							name="firstName"
							defaultValue={v.firstName ?? ""}
							required
							autoFocus={!v.id}
							className={inputClass}
						/>
					</Field>
					<Field id="p-last" label="Last name">
						<Input
							id="p-last"
							name="lastName"
							defaultValue={v.lastName ?? ""}
							required
							className={inputClass}
						/>
					</Field>
					<Field id="p-middle" label="Middle name">
						<Input
							id="p-middle"
							name="middleName"
							defaultValue={v.middleName ?? ""}
							className={inputClass}
						/>
					</Field>
					<Field
						id="p-nick"
						label="Goes by"
						hint="Shown instead of the first name."
					>
						<Input
							id="p-nick"
							name="nickname"
							defaultValue={v.nickname ?? ""}
							className={inputClass}
						/>
					</Field>
				</div>
			</Section>

			<Section title="Contact">
				<div className="grid gap-4 sm:grid-cols-2">
					<Field id="p-email" label="Email">
						<Input
							id="p-email"
							name="email"
							type="email"
							autoComplete="email"
							defaultValue={v.email ?? ""}
							className={inputClass}
						/>
					</Field>
					<Field id="p-phone" label="Mobile phone">
						<Input
							id="p-phone"
							name="phone"
							type="tel"
							autoComplete="tel"
							defaultValue={v.phone ?? ""}
							className={inputClass}
						/>
					</Field>
				</div>
				<Field id="p-addr1" label="Street address">
					<Input
						id="p-addr1"
						name="addressLine1"
						autoComplete="address-line1"
						defaultValue={v.addressLine1 ?? ""}
						className={inputClass}
					/>
				</Field>
				<Field id="p-addr2" label="Apartment, suite, etc.">
					<Input
						id="p-addr2"
						name="addressLine2"
						autoComplete="address-line2"
						defaultValue={v.addressLine2 ?? ""}
						className={inputClass}
					/>
				</Field>
				<div className="grid grid-cols-[1fr_5rem_7rem] gap-3">
					<Field id="p-city" label="City">
						<Input
							id="p-city"
							name="city"
							autoComplete="address-level2"
							defaultValue={v.city ?? ""}
							className={inputClass}
						/>
					</Field>
					<Field id="p-state" label="State">
						<Input
							id="p-state"
							name="state"
							autoComplete="address-level1"
							defaultValue={v.state ?? ""}
							className={inputClass}
						/>
					</Field>
					<Field id="p-zip" label="ZIP">
						<Input
							id="p-zip"
							name="postalCode"
							inputMode="numeric"
							autoComplete="postal-code"
							defaultValue={v.postalCode ?? ""}
							className={inputClass}
						/>
					</Field>
				</div>
			</Section>

			<Section title="Personal">
				<div className="grid gap-4 sm:grid-cols-2">
					<Field id="p-birth" label="Birthday">
						<Input
							id="p-birth"
							name="birthdate"
							type="date"
							defaultValue={dateInputValue(v.birthdate ?? null)}
							className={inputClass}
						/>
					</Field>
					<Field id="p-anniv" label="Wedding anniversary">
						<Input
							id="p-anniv"
							name="anniversary"
							type="date"
							defaultValue={dateInputValue(v.anniversary ?? null)}
							className={inputClass}
						/>
					</Field>
					<Field id="p-gender" label="Gender">
						<select
							id="p-gender"
							name="gender"
							defaultValue={v.gender === "unspecified" ? "" : (v.gender ?? "")}
							className={selectClass}
						>
							<option value="">—</option>
							{GENDER_CHOICES.map((g) => (
								<option key={g} value={g}>
									{GENDER_LABEL[g]}
								</option>
							))}
						</select>
					</Field>
					<Field id="p-marital" label="Marital status">
						<select
							id="p-marital"
							name="maritalStatus"
							defaultValue={v.maritalStatus ?? ""}
							className={selectClass}
						>
							<option value="">—</option>
							{MARITAL_STATUSES.map((m) => (
								<option key={m} value={m}>
									{MARITAL_LABEL[m]}
								</option>
							))}
						</select>
					</Field>
				</div>
			</Section>

			{mode === "full" ? (
				<Section title="Church">
					<div className="grid gap-4 sm:grid-cols-2">
						<Field id="p-status" label="Status">
							<select
								id="p-status"
								name="membershipStatusId"
								defaultValue={v.membershipStatusId ?? ""}
								className={selectClass}
							>
								<option value="">—</option>
								{statuses.map((s) => (
									<option key={s.id} value={s.id}>
										{s.name}
									</option>
								))}
							</select>
						</Field>
						<Field
							id="p-join"
							label="First connected"
							hint="When they first came or joined."
						>
							<Input
								id="p-join"
								name="joinDate"
								type="date"
								defaultValue={dateInputValue(v.joinDate ?? null)}
								className={inputClass}
							/>
						</Field>
						{showCampusPicker ? (
							<Field id="p-campus" label="Location">
								<select
									id="p-campus"
									name="campusId"
									required
									defaultValue={v.campusId ?? campuses[0]?.id}
									className={selectClass}
								>
									{campuses.map((c) => (
										<option key={c.id} value={c.id}>
											{c.name}
											{!c.isActive ? " (inactive)" : ""}
										</option>
									))}
								</select>
							</Field>
						) : null}
					</div>
				</Section>
			) : null}

			<div className="flex gap-2">
				<Button type="submit" className="h-11 rounded-full px-6 font-semibold">
					{submitLabel}
				</Button>
				<Button
					type="button"
					variant="ghost"
					asChild
					className="h-11 rounded-full"
				>
					<Link href={cancelHref}>{cancelLabel}</Link>
				</Button>
			</div>
		</form>
	);
}
