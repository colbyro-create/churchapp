// Name fields for someone signed in with no church record yet (docs/07 §
// 45, § 91). When the account already has a first and last name, they're
// filled in and folded away ("Joining as Colby Olivier · Change"), so
// joining is one tap; otherwise the boxes show, filled with what we have.
// The fields still go with the form when folded (closed <details> content
// is submitted).

const INPUT =
	"h-12 w-full rounded-xl border border-border bg-background px-3.5 text-base outline-none focus:ring-2 focus:ring-ring";

function Fields({
	firstName,
	lastName,
}: {
	firstName: string;
	lastName: string;
}) {
	return (
		<div className="flex flex-col gap-3">
			<div className="grid gap-3 sm:grid-cols-2">
				<label className="flex flex-col gap-1 font-semibold text-sm">
					First name
					<input
						name="firstName"
						required
						maxLength={80}
						autoComplete="given-name"
						defaultValue={firstName}
						className={INPUT}
					/>
				</label>
				<label className="flex flex-col gap-1 font-semibold text-sm">
					Last name
					<input
						name="lastName"
						required
						maxLength={80}
						autoComplete="family-name"
						defaultValue={lastName}
						className={INPUT}
					/>
				</label>
			</div>
			<label className="flex flex-col gap-1 font-semibold text-sm">
				Phone (optional)
				<input
					name="phone"
					type="tel"
					maxLength={30}
					autoComplete="tel"
					className={INPUT}
				/>
			</label>
		</div>
	);
}

export function MyNameFields({
	firstName,
	lastName,
	verb = "Joining",
}: {
	firstName: string;
	lastName: string;
	/** "Joining as …" / "Asking as …". */
	verb?: string;
}) {
	const first = firstName.trim();
	const last = lastName.trim();
	if (!first || !last) {
		return (
			<>
				<p className="text-sm">
					We don&rsquo;t have you in our church records yet — tell us your name
					so people know who you are.
				</p>
				<Fields firstName={first} lastName={last} />
			</>
		);
	}
	return (
		<details className="group text-sm">
			<summary className="cursor-pointer list-none text-muted-foreground [&::-webkit-details-marker]:hidden">
				{verb} as{" "}
				<b className="text-foreground">
					{first} {last}
				</b>{" "}
				· <span className="underline group-open:hidden">Change</span>
			</summary>
			<div className="mt-3">
				<Fields firstName={first} lastName={last} />
			</div>
		</details>
	);
}
