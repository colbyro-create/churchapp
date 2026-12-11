// The "continue as guest" details (docs/07 § 55): name, email, phone, the
// 18+ box, and a hidden trap field bots fill in. Used by the guest event
// sign-up and the guest "ask to join" forms.

import { Input } from "@/components/ui/input";

const label = "flex flex-col gap-1.5 font-medium text-sm";

export function GuestFields({
	values = {},
}: {
	values?: Record<string, string>;
}) {
	return (
		<>
			{/* Hidden from people; bots fill it in and get ignored. */}
			<div
				aria-hidden="true"
				className="absolute -left-[9999px] h-0 overflow-hidden"
			>
				<label>
					Website
					<input name="website" tabIndex={-1} autoComplete="off" />
				</label>
			</div>
			<div className="grid gap-3 sm:grid-cols-2">
				<label htmlFor="g-firstName" className={label}>
					First name
					<Input
						id="g-firstName"
						name="firstName"
						required
						maxLength={80}
						autoComplete="given-name"
						defaultValue={values.firstName}
					/>
				</label>
				<label htmlFor="g-lastName" className={label}>
					Last name
					<Input
						id="g-lastName"
						name="lastName"
						required
						maxLength={80}
						autoComplete="family-name"
						defaultValue={values.lastName}
					/>
				</label>
				<label htmlFor="g-email" className={label}>
					Email
					<Input
						id="g-email"
						name="email"
						type="email"
						required
						maxLength={200}
						autoComplete="email"
						defaultValue={values.email}
					/>
				</label>
				<label htmlFor="g-phone" className={label}>
					<span>
						Phone{" "}
						<span className="font-normal text-muted-foreground text-xs">
							(optional)
						</span>
					</span>
					<Input
						id="g-phone"
						name="phone"
						type="tel"
						maxLength={30}
						autoComplete="tel"
						defaultValue={values.phone}
					/>
				</label>
			</div>
			<label className="flex items-start gap-2.5 text-sm">
				<input
					type="checkbox"
					name="adult"
					required
					defaultChecked={values.adult === "on"}
					className="mt-0.5 size-5 shrink-0 accent-[var(--color-hc-teal)]"
				/>
				<span>
					I&rsquo;m 18 or older.{" "}
					<span className="text-muted-foreground">
						Signing up someone younger? A parent signs in to add their kids.
					</span>
				</span>
			</label>
		</>
	);
}
