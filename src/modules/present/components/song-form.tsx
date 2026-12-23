// The song form (docs/07 § 125): title, details, lyrics and the usual order.
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/modules/service-planning/components/plan-ui";

export const textareaClass =
	"w-full rounded-xl border border-input bg-transparent px-3 py-2 text-base shadow-xs focus-visible:border-ring focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50";

export const LYRICS_HINT =
	"Put each part's name in brackets on its own line, like [Verse 1] or [Chorus]. A blank line starts a new slide.";

export function SongForm({
	action,
	song,
	submit,
	back,
}: {
	action: (formData: FormData) => Promise<void>;
	song?: {
		id: string;
		title: string;
		author: string | null;
		ccliNumber: string | null;
		defaultKey: string | null;
		lyrics: string | null;
		sequence: string | null;
	};
	submit: string;
	back?: string;
}) {
	return (
		<form action={action} className="flex flex-col gap-4">
			{song ? <input type="hidden" name="id" value={song.id} /> : null}
			{back ? <input type="hidden" name="back" value={back} /> : null}
			<div className="grid gap-4 md:grid-cols-[2fr_1fr]">
				<Field label="Title" htmlFor="song-title">
					<Input
						id="song-title"
						name="title"
						required
						maxLength={120}
						defaultValue={song?.title ?? ""}
					/>
				</Field>
				<Field label="Key" htmlFor="song-key" hint="Like G, Bb or C#m.">
					<Input
						id="song-key"
						name="defaultKey"
						maxLength={8}
						defaultValue={song?.defaultKey ?? ""}
					/>
				</Field>
				<Field label="Written by" htmlFor="song-author">
					<Input
						id="song-author"
						name="author"
						maxLength={160}
						defaultValue={song?.author ?? ""}
					/>
				</Field>
				<Field
					label="CCLI song number"
					htmlFor="song-ccli"
					hint="Shown small on the first slide for your licence."
				>
					<Input
						id="song-ccli"
						name="ccliNumber"
						maxLength={20}
						inputMode="numeric"
						defaultValue={song?.ccliNumber ?? ""}
					/>
				</Field>
			</div>
			<Field label="Lyrics" htmlFor="song-lyrics" hint={LYRICS_HINT}>
				<textarea
					id="song-lyrics"
					name="lyrics"
					rows={18}
					maxLength={20000}
					defaultValue={song?.lyrics ?? ""}
					placeholder={"[Verse 1]\nFirst line\nSecond line\n\n[Chorus]\n…"}
					className={`${textareaClass} font-mono text-sm leading-6`}
				/>
			</Field>
			<Field
				label="Usual order"
				htmlFor="song-sequence"
				hint="Part names with commas, like: Verse 1, Chorus, Verse 2, Chorus, Bridge. Short names work too (V1, C, B). Leave empty to use the lyrics as written."
			>
				<Input
					id="song-sequence"
					name="sequence"
					maxLength={400}
					defaultValue={song?.sequence ?? ""}
				/>
			</Field>
			<div>
				<Button type="submit">{submit}</Button>
			</div>
		</form>
	);
}
