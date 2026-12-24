// Present looks + CCLI licence (docs/07 § 127): one look per kind of slide,
// so every song, verse and sermon point looks the same every week.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { ProjectorScreen } from "@/modules/present/components/screens";
import { EMPTY_FRAME } from "@/modules/present/frame";
import {
	saveThemesFormAction,
	setCcliLicenseFormAction,
} from "@/modules/present/live-actions";
import { getPresentLooks } from "@/modules/present/queries";
import {
	FONT_LABEL,
	FONTS,
	PLACE_LABEL,
	PLACES,
	SHADE_LABEL,
	SHADES,
	THEME_KIND_LABEL,
	THEME_KINDS,
	type ThemeKind,
} from "@/modules/present/themes";
import { Done, Msg } from "@/modules/service-planning/components/plan-ui";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Slide looks" };

// Public-domain sample words only.
const SAMPLE: Record<
	ThemeKind,
	{
		text: string;
		caption: string | null;
		cueKind: "song" | "scripture" | "words";
	}
> = {
	lyrics: {
		text: "Amazing grace how sweet the sound\nThat saved a wretch like me",
		caption: null,
		cueKind: "song",
	},
	scripture: {
		text: "The Lord is my shepherd; I shall not want.",
		caption: "Psalm 23:1 (ESV)",
		cueKind: "scripture",
	},
	words: {
		text: "God is faithful in every season",
		caption: null,
		cueKind: "words",
	},
};

const select = "h-11 w-full rounded-xl border bg-background px-3 text-sm";

export default async function LooksPage({
	searchParams,
}: {
	searchParams: Promise<{ msg?: string; done?: string }>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "present.view")) notFound();
	const edit = can(user, "present.edit");
	const sp = await searchParams;
	const { themes, ccliLicense } = await getPresentLooks(user);
	return (
		<main className="flex w-full flex-col gap-6">
			<PageHeader
				back={{ href: "/services/media", label: "Media library" }}
				title="Slide looks"
				description="Pick the look once — every song, verse and sermon point follows it."
			/>
			<Msg msg={sp.msg} />
			<Done msg={sp.done} />
			<form action={saveThemesFormAction} className="flex flex-col gap-4">
				<div className="grid gap-4 lg:grid-cols-3">
					{THEME_KINDS.map((k) => {
						const t = themes[k];
						return (
							<fieldset
								key={k}
								disabled={!edit}
								className="flex flex-col gap-3 rounded-2xl border bg-card p-4"
							>
								<legend className="float-left mb-1 font-semibold text-lg">
									{THEME_KIND_LABEL[k]}
								</legend>
								<div className="clear-both aspect-video overflow-hidden rounded-xl">
									<ProjectorScreen
										preview
										frame={{
											...EMPTY_FRAME,
											mode: "live",
											themes,
											cueKind: SAMPLE[k].cueKind,
											slide: {
												label: null,
												text: SAMPLE[k].text,
												caption: SAMPLE[k].caption,
											},
										}}
									/>
								</div>
								<label className="flex flex-col gap-1 text-sm">
									Text size ({t.size}%)
									<input
										type="range"
										name={`${k}.size`}
										min={70}
										max={140}
										step={5}
										defaultValue={t.size}
									/>
								</label>
								<label className="flex flex-col gap-1 text-sm">
									Where
									<select
										name={`${k}.place`}
										defaultValue={t.place}
										className={select}
									>
										{PLACES.map((p) => (
											<option key={p} value={p}>
												{PLACE_LABEL[p]}
											</option>
										))}
									</select>
								</label>
								<label className="flex flex-col gap-1 text-sm">
									Behind the words
									<select
										name={`${k}.shade`}
										defaultValue={t.shade}
										className={select}
									>
										{SHADES.map((p) => (
											<option key={p} value={p}>
												{SHADE_LABEL[p]}
											</option>
										))}
									</select>
								</label>
								<label className="flex flex-col gap-1 text-sm">
									Letters
									<select
										name={`${k}.font`}
										defaultValue={t.font}
										className={select}
									>
										{FONTS.map((p) => (
											<option key={p} value={p}>
												{FONT_LABEL[p]}
											</option>
										))}
									</select>
								</label>
								<label className="flex min-h-11 items-center gap-3 text-sm">
									<input
										type="checkbox"
										name={`${k}.caps`}
										defaultChecked={t.caps}
										className="size-5"
									/>
									ALL CAPITALS
								</label>
							</fieldset>
						);
					})}
				</div>
				{edit ? (
					<div>
						<Button type="submit">Save looks</Button>
						<p className="mt-2 text-muted-foreground text-sm">
							The pictures above update after you save. In the Present app, tap
							Update slides.
						</p>
					</div>
				) : null}
			</form>

			<section className="flex max-w-xl flex-col gap-3 rounded-2xl border bg-card p-4">
				<h2 className="font-semibold text-lg">CCLI licence number</h2>
				<p className="text-muted-foreground text-sm">
					Shown with the song credit on the first slide of every song.
				</p>
				<form
					action={setCcliLicenseFormAction}
					className="flex flex-wrap gap-2"
				>
					<label htmlFor="ccli" className="sr-only">
						CCLI licence number
					</label>
					<Input
						id="ccli"
						name="license"
						inputMode="numeric"
						defaultValue={ccliLicense ?? ""}
						disabled={!edit}
						className="max-w-56"
						placeholder="e.g. 1234567"
					/>
					{edit ? (
						<Button type="submit" variant="outline">
							Save
						</Button>
					) : null}
				</form>
			</section>
		</main>
	);
}
