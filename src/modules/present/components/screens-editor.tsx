"use client";
// /slides/screens (docs/07 § 132): name the screens, choose what kind each
// is, and make screen setups — a grid of screens × what they show.
import { Plus, Trash2 } from "lucide-react";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { saveScreensAction } from "../live-actions";
import {
	LAYER_LABEL,
	LAYERS,
	type Layer,
	MAX_SCREENS,
	MAX_SETUPS,
	newId,
	SCREEN_ROLE_LABEL,
	SCREEN_ROLES,
	type ScreenConfig,
	type ScreenRole,
	type ScreenSetup,
	type ScreensData,
	STAGE_LAYOUT_LABEL,
	STAGE_LAYOUTS,
	type StageLayout,
} from "../screens";

const select = "h-11 w-full rounded-xl border bg-background px-3 text-sm";

/** Layers that mean something for each kind of screen. */
const ROLE_LAYERS: Record<ScreenRole, Layer[]> = {
	audience: [...LAYERS],
	stage: [],
	stream: ["words", "messages"],
	lobby: [],
};

export function ScreensEditor({
	initial,
	canEdit,
}: {
	initial: ScreensData;
	canEdit: boolean;
}) {
	const [screens, setScreens] = useState<ScreenConfig[]>(initial.screens);
	const [setups, setSetups] = useState<ScreenSetup[]>(initial.setups);
	const [saved, setSaved] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [pending, start] = useTransition();
	const dirty = () => {
		setSaved(null);
		setError(null);
	};
	const upd = (id: string, over: Partial<ScreenConfig>) => {
		dirty();
		setScreens((l) => l.map((s) => (s.id === id ? { ...s, ...over } : s)));
	};
	const addScreen = () => {
		dirty();
		const name = `Screen ${screens.length + 1}`;
		setScreens((l) => [
			...l,
			{
				id: newId(
					name,
					l.map((s) => s.id),
				),
				name,
				role: "audience",
				layout: "singers",
				bg: "green",
			},
		]);
	};
	const removeScreen = (id: string) => {
		dirty();
		setScreens((l) => l.filter((s) => s.id !== id));
		setSetups((l) =>
			l.map((st) => {
				const { [id]: _gone, ...off } = st.off;
				return { ...st, off };
			}),
		);
	};
	const addSetup = () => {
		dirty();
		const name = `Setup ${setups.length + 1}`;
		setSetups((l) => [
			...l,
			{
				id: newId(
					name,
					l.map((s) => s.id),
				),
				name,
				off: {},
			},
		]);
	};
	const toggle = (setupId: string, screenId: string, layer: Layer) => {
		dirty();
		setSetups((l) =>
			l.map((st) => {
				if (st.id !== setupId) return st;
				const cur = st.off[screenId] ?? [];
				const next = cur.includes(layer)
					? cur.filter((x) => x !== layer)
					: [...cur, layer];
				return { ...st, off: { ...st.off, [screenId]: next } };
			}),
		);
	};
	const save = () =>
		start(async () => {
			const r = await saveScreensAction({ screens, setups });
			if (r.ok) {
				setScreens(r.data.screens);
				setSetups(r.data.setups);
				setSaved("Screens saved. Open Present again to use them.");
			} else setError(r.error.message);
		});

	return (
		<div className="flex flex-col gap-6">
			<section className="flex flex-col gap-3 rounded-3xl border bg-card p-5">
				<div>
					<h2 className="font-bold font-heading text-xl">Screens</h2>
					<p className="text-muted-foreground text-sm">
						Each screen opens in its own window on the Sunday computer. Drag it
						onto that display and tap Full screen.
					</p>
				</div>
				<ul className="flex flex-col gap-3">
					{screens.map((s) => (
						<li
							key={s.id}
							className="grid gap-3 rounded-2xl border p-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_minmax(0,1.3fr)_auto]"
						>
							<label
								htmlFor={`screen-${s.id}`}
								className="flex flex-col gap-1 text-sm"
							>
								Name
								<Input
									id={`screen-${s.id}`}
									value={s.name}
									maxLength={40}
									disabled={!canEdit}
									onChange={(e) => upd(s.id, { name: e.target.value })}
								/>
							</label>
							<label className="flex flex-col gap-1 text-sm">
								Kind of screen
								<select
									className={select}
									value={s.role}
									disabled={!canEdit}
									onChange={(e) =>
										upd(s.id, { role: e.target.value as ScreenRole })
									}
								>
									{SCREEN_ROLES.map((r) => (
										<option key={r} value={r}>
											{SCREEN_ROLE_LABEL[r]}
										</option>
									))}
								</select>
							</label>
							{s.role === "stage" ? (
								<label className="flex flex-col gap-1 text-sm">
									Layout
									<select
										className={select}
										value={s.layout}
										disabled={!canEdit}
										onChange={(e) =>
											upd(s.id, { layout: e.target.value as StageLayout })
										}
									>
										{STAGE_LAYOUTS.map((l) => (
											<option key={l} value={l}>
												{STAGE_LAYOUT_LABEL[l]}
											</option>
										))}
									</select>
								</label>
							) : s.role === "stream" ? (
								<label className="flex flex-col gap-1 text-sm">
									Background
									<select
										className={select}
										value={s.bg}
										disabled={!canEdit}
										onChange={(e) =>
											upd(s.id, {
												bg: e.target.value === "black" ? "black" : "green",
											})
										}
									>
										<option value="green">
											Green (the switcher keys it out)
										</option>
										<option value="black">Black</option>
									</select>
								</label>
							) : (
								<span />
							)}
							{canEdit ? (
								<Button
									type="button"
									variant="outline"
									className="self-end"
									disabled={screens.length <= 1}
									onClick={() => removeScreen(s.id)}
									aria-label={`Remove ${s.name}`}
								>
									<Trash2 className="size-4" aria-hidden="true" />
								</Button>
							) : null}
						</li>
					))}
				</ul>
				{canEdit && screens.length < MAX_SCREENS ? (
					<Button
						type="button"
						variant="outline"
						className="self-start"
						onClick={addScreen}
					>
						<Plus className="size-4" aria-hidden="true" />
						Add a screen
					</Button>
				) : null}
			</section>

			<section className="flex flex-col gap-3 rounded-3xl border bg-card p-5">
				<div>
					<h2 className="font-bold font-heading text-xl">Screen setups</h2>
					<p className="text-muted-foreground text-sm">
						Pick a setup in Present to change what every screen shows at once.
						Untick something to hide it on that screen.
					</p>
				</div>
				{setups.map((st) => (
					<div
						key={st.id}
						className="flex flex-col gap-3 rounded-2xl border p-3"
					>
						<div className="flex items-end gap-2">
							<label
								htmlFor={`setup-${st.id}`}
								className="flex min-w-0 flex-1 flex-col gap-1 text-sm"
							>
								Setup name
								<Input
									id={`setup-${st.id}`}
									value={st.name}
									maxLength={40}
									disabled={!canEdit}
									onChange={(e) => {
										dirty();
										setSetups((l) =>
											l.map((x) =>
												x.id === st.id ? { ...x, name: e.target.value } : x,
											),
										);
									}}
								/>
							</label>
							{canEdit ? (
								<Button
									type="button"
									variant="outline"
									disabled={setups.length <= 1}
									onClick={() => {
										dirty();
										setSetups((l) => l.filter((x) => x.id !== st.id));
									}}
									aria-label={`Remove ${st.name}`}
								>
									<Trash2 className="size-4" aria-hidden="true" />
								</Button>
							) : null}
						</div>
						<div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
							{screens.map((sc) => {
								const layers = ROLE_LAYERS[sc.role];
								return (
									<fieldset key={sc.id} className="rounded-xl bg-muted/50 p-3">
										<legend className="font-semibold text-sm">{sc.name}</legend>
										{layers.length ? (
											layers.map((l) => (
												<label
													key={l}
													className="flex min-h-11 items-center gap-3 text-sm"
												>
													<input
														type="checkbox"
														className="size-5 accent-[#016E82]"
														disabled={!canEdit}
														checked={!(st.off[sc.id] ?? []).includes(l)}
														onChange={() => toggle(st.id, sc.id, l)}
													/>
													{LAYER_LABEL[l]}
												</label>
											))
										) : (
											<p className="py-2 text-muted-foreground text-sm">
												{sc.role === "stage"
													? "Always shows the stage view."
													: "Always plays the announcements."}
											</p>
										)}
									</fieldset>
								);
							})}
						</div>
					</div>
				))}
				{canEdit && setups.length < MAX_SETUPS ? (
					<Button
						type="button"
						variant="outline"
						className="self-start"
						onClick={addSetup}
					>
						<Plus className="size-4" aria-hidden="true" />
						Add a setup
					</Button>
				) : null}
			</section>

			{canEdit ? (
				<div className="sticky bottom-4 flex flex-wrap items-center gap-3 rounded-3xl border bg-card p-3 shadow-lg">
					<Button type="button" onClick={save} disabled={pending}>
						{pending ? "Saving…" : "Save screens"}
					</Button>
					{saved ? (
						<p role="status" className="text-sm">
							{saved}
						</p>
					) : null}
					{error ? (
						<p role="alert" className="text-hc-coral text-sm">
							{error}
						</p>
					) : null}
				</div>
			) : null}
		</div>
	);
}
