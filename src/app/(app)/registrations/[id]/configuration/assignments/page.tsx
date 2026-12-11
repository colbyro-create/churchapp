// Configuration → Assignments (docs/07 § 58): kinds (Cabin, Bus) and their
// places (Cabin A, 8 spots). People are placed on the Assignments tab.

import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import {
	AssignmentOptionForm,
	AssignmentTypeForm,
} from "@/modules/registrations/components/extras-forms";
import {
	removeAssignmentOptionFormAction,
	removeAssignmentTypeFormAction,
} from "@/modules/registrations/extras-actions";
import { getAssignmentConfig } from "@/modules/registrations/extras-queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Assignments · Registration" };

export default async function AssignmentConfigPage({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const user = await getCurrentUser();
	const { id } = await params;
	const types = await getAssignmentConfig(user, id);
	return (
		<>
			<div>
				<h2 className="font-bold font-heading text-xl">Assignments</h2>
				<p className="text-muted-foreground text-sm">
					Kinds of places to put people — cabins, buses, rooms, small groups.
					Then place people on the{" "}
					<Link
						href={`/registrations/${id}/assignments`}
						className="text-hc-accent hover:underline"
					>
						Assignments tab
					</Link>
					.
				</p>
			</div>
			{types.map((t) => (
				<section
					key={t.id}
					className="flex flex-col gap-3 rounded-3xl border border-border bg-card p-4"
				>
					<div className="flex flex-wrap items-baseline justify-between gap-2">
						<h3 className="font-bold font-heading text-lg">{t.name}</h3>
						<span className="text-muted-foreground text-xs">
							{t.visibleToAttendees
								? "Families can see their place"
								: "Only leaders see this"}
						</span>
					</div>
					{t.options.length ? (
						<ul className="flex flex-col divide-y divide-border rounded-2xl bg-muted/50 px-3">
							{t.options.map((o) => (
								<li key={o.id} className="py-2">
									<details>
										<summary className="flex cursor-pointer items-center justify-between gap-2 text-sm">
											<span className="font-medium">{o.name}</span>
											<span className="text-muted-foreground tabular-nums">
												{o.capacity === null
													? `${o.taken} placed · no limit`
													: `${o.taken} of ${o.capacity}`}
											</span>
										</summary>
										<div className="mt-2 flex flex-col gap-2">
											<AssignmentOptionForm
												registrationId={id}
												typeId={t.id}
												initial={{
													id: o.id,
													name: o.name,
													capacity: o.capacity ? String(o.capacity) : "",
												}}
											/>
											<form action={removeAssignmentOptionFormAction}>
												<input type="hidden" name="id" value={o.id} />
												<input type="hidden" name="registrationId" value={id} />
												<Button
													type="submit"
													variant="ghost"
													size="sm"
													className="text-destructive"
												>
													Remove {o.name}
												</Button>
											</form>
										</div>
									</details>
								</li>
							))}
						</ul>
					) : (
						<p className="text-muted-foreground text-sm">No places yet.</p>
					)}
					<AssignmentOptionForm registrationId={id} typeId={t.id} />
					<details className="text-sm">
						<summary className="cursor-pointer text-hc-accent">
							Edit {t.name}
						</summary>
						<div className="mt-3 flex flex-col gap-3">
							<AssignmentTypeForm
								registrationId={id}
								initial={{
									id: t.id,
									name: t.name,
									visibleToAttendees: t.visibleToAttendees,
								}}
							/>
							<form action={removeAssignmentTypeFormAction}>
								<input type="hidden" name="id" value={t.id} />
								<input type="hidden" name="registrationId" value={id} />
								<Button
									type="submit"
									variant="ghost"
									className="text-destructive"
								>
									Remove {t.name} and everyone's places in it
								</Button>
							</form>
						</div>
					</details>
				</section>
			))}
			<section className="flex flex-col gap-3 rounded-3xl border border-border bg-card p-4">
				<h3 className="font-bold font-heading">Add a kind of assignment</h3>
				<AssignmentTypeForm registrationId={id} />
			</section>
		</>
	);
}
