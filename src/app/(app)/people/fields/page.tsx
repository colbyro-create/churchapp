import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import {
	createFieldFormAction,
	setFieldActiveFormAction,
	updateFieldFormAction,
} from "@/modules/custom-fields/actions";
import { listCustomFields } from "@/modules/custom-fields/queries";
import { FIELD_TYPE_LABEL, FIELD_TYPES } from "@/modules/custom-fields/values";

export const dynamic = "force-dynamic";

const selectClass =
	"h-9 w-full rounded-xl border border-input bg-transparent px-2.5 text-sm";
const textareaClass =
	"w-full rounded-xl border border-input bg-transparent px-3 py-2 text-sm";

function WhoSees({ defaultChecked }: { defaultChecked: boolean }) {
	return (
		<label className="flex items-start gap-2 text-sm">
			<input
				type="checkbox"
				name="memberEditable"
				defaultChecked={defaultChecked}
				className="mt-0.5 size-4 accent-primary"
			/>
			<span>
				The person can see and change this
				<span className="block text-muted-foreground text-xs">
					Parents can too, for their children. Leave unticked for staff &amp;
					leaders only.
				</span>
			</span>
		</label>
	);
}

export default async function CustomFieldsPage() {
	const user = await getCurrentUser();
	if (!can(user, "fields.manage")) notFound();
	const fields = await listCustomFields(user, { includeArchived: true });

	return (
		<main className="mx-auto flex w-full max-w-2xl flex-col gap-5">
			<Link
				href="/people"
				className="text-muted-foreground text-sm hover:underline"
			>
				← People
			</Link>
			<div>
				<h1 className="font-bold font-heading text-2xl">Profile fields</h1>
				<p className="text-muted-foreground text-sm">
					Extra questions on every profile, like &ldquo;T-shirt size&rdquo; or
					&ldquo;Baptized&rdquo;. Please don&rsquo;t use these for medical or
					allergy information. That gets its own protected place later.
				</p>
			</div>

			<form
				action={createFieldFormAction}
				className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 sm:p-5"
			>
				<h2 className="font-semibold text-sm">Add a field</h2>
				<div className="grid gap-3 sm:grid-cols-2">
					<div className="flex flex-col gap-1.5">
						<label htmlFor="field-name" className="text-sm">
							Name
						</label>
						<Input id="field-name" name="name" required maxLength={60} />
					</div>
					<div className="flex flex-col gap-1.5">
						<label htmlFor="field-type" className="text-sm">
							Answer type
						</label>
						<select
							id="field-type"
							name="fieldType"
							defaultValue="text"
							className={selectClass}
						>
							{FIELD_TYPES.map((t) => (
								<option key={t} value={t}>
									{FIELD_TYPE_LABEL[t]}
								</option>
							))}
						</select>
					</div>
				</div>
				<div className="flex flex-col gap-1.5">
					<label htmlFor="field-options" className="text-sm">
						Choices{" "}
						<span className="text-muted-foreground text-xs">
							(only for &ldquo;Choose one&rdquo;; one per line)
						</span>
					</label>
					<textarea
						id="field-options"
						name="options"
						rows={3}
						placeholder={"Small\nMedium\nLarge"}
						className={textareaClass}
					/>
				</div>
				<WhoSees defaultChecked={false} />
				<Button type="submit" className="self-start">
					Add field
				</Button>
			</form>

			{fields.length === 0 ? (
				<p className="rounded-2xl border border-dashed p-6 text-center text-muted-foreground text-sm">
					No fields yet.
				</p>
			) : (
				<ul className="flex flex-col gap-3">
					{fields.map((f) => (
						<li
							key={f.id}
							className={`rounded-2xl border border-border bg-card p-4 ${f.isActive ? "" : "opacity-60"}`}
						>
							<details>
								<summary className="flex cursor-pointer list-none items-center gap-3">
									<span className="min-w-0 flex-1">
										<span className="block truncate font-medium">
											{f.name}
											{f.isActive ? "" : " (archived)"}
										</span>
										<span className="block text-muted-foreground text-xs">
											{FIELD_TYPE_LABEL[f.fieldType]} ·{" "}
											{f.memberEditable
												? "Person can see and change"
												: "Staff & leaders only"}{" "}
											· {f.answered} answered
										</span>
									</span>
									<span className="text-primary text-sm">Edit</span>
								</summary>
								<form
									action={updateFieldFormAction}
									className="mt-3 flex flex-col gap-3"
								>
									<input type="hidden" name="fieldId" value={f.id} />
									<Input
										name="name"
										required
										maxLength={60}
										defaultValue={f.name}
										aria-label="Name"
									/>
									{f.fieldType === "choice" ? (
										<textarea
											name="options"
											rows={3}
											defaultValue={f.options.join("\n")}
											aria-label="Choices, one per line"
											className={textareaClass}
										/>
									) : null}
									<WhoSees defaultChecked={f.memberEditable} />
									<div className="flex gap-2">
										<Button type="submit" size="sm">
											Save
										</Button>
									</div>
								</form>
								<form action={setFieldActiveFormAction} className="mt-2">
									<input type="hidden" name="fieldId" value={f.id} />
									<input
										type="hidden"
										name="isActive"
										value={f.isActive ? "false" : "true"}
									/>
									<Button type="submit" size="sm" variant="ghost">
										{f.isActive ? "Archive" : "Restore"}
									</Button>
								</form>
							</details>
						</li>
					))}
				</ul>
			)}
		</main>
	);
}
