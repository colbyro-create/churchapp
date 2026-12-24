"use client";
// "This computer" media (docs/07 § 130): Chrome / Edge on the Sunday Mac
// remember one folder (File System Access API, handle kept in IndexedDB on
// this computer only). Files play straight from the disk through blob: links
// — the projector windows already accept those (same as offline copies).
// Nothing is uploaded; our server never sees the files or their names.

import { useCallback, useEffect, useRef, useState } from "react";
import type { Backdrop } from "../deck";
import {
	displayName,
	groupLocal,
	type LocalEntry,
	localId,
	localKind,
} from "../local-folder";

export type LocalState =
	| "loading"
	| "unsupported" // Safari / iPad / Firefox
	| "none" // no folder chosen yet
	| "permission" // chosen before; Chrome needs one tap to allow again
	| "ready";

export type LocalFolder = { id: string; name: string; items: Backdrop[] };

type Perm = "granted" | "denied" | "prompt";
type DirHandle = {
	kind: "directory";
	name: string;
	values(): AsyncIterable<DirHandle | FileHandle>;
	queryPermission(o: { mode: "read" }): Promise<Perm>;
	requestPermission(o: { mode: "read" }): Promise<Perm>;
};
type FileHandle = { kind: "file"; name: string; getFile(): Promise<File> };
type PickerWindow = Window & {
	showDirectoryPicker?: (o?: {
		id?: string;
		mode?: "read";
		startIn?: string;
	}) => Promise<DirHandle>;
};

const DB = "hc-present";
const STORE = "handles";
const KEY = "media-folder";

function openDb(): Promise<IDBDatabase> {
	return new Promise((resolve, reject) => {
		const r = indexedDB.open(DB, 1);
		r.onupgradeneeded = () => r.result.createObjectStore(STORE);
		r.onsuccess = () => resolve(r.result);
		r.onerror = () => reject(r.error);
	});
}
async function dbDo<T>(
	mode: IDBTransactionMode,
	fn: (s: IDBObjectStore) => IDBRequest,
): Promise<T> {
	const db = await openDb();
	return new Promise((resolve, reject) => {
		const req = fn(db.transaction(STORE, mode).objectStore(STORE));
		req.onsuccess = () => resolve(req.result as T);
		req.onerror = () => reject(req.error);
	});
}

/** Folder + one level of sub-folders; 2,000 files at most. */
async function readFolder(
	dir: DirHandle,
): Promise<{ entry: LocalEntry; file: FileHandle }[]> {
	const out: { entry: LocalEntry; file: FileHandle }[] = [];
	for await (const h of dir.values()) {
		if (out.length >= 2000) break;
		if (h.kind === "file") {
			if (localKind(h.name))
				out.push({
					entry: { path: h.name, folder: "", name: h.name },
					file: h,
				});
		} else if (!h.name.startsWith(".")) {
			for await (const f of h.values()) {
				if (out.length >= 2000) break;
				if (f.kind === "file" && localKind(f.name))
					out.push({
						entry: {
							path: `${h.name}/${f.name}`,
							folder: h.name,
							name: f.name,
						},
						file: f,
					});
			}
		}
	}
	return out;
}

function releaseUrls(urls: { current: string[] }) {
	for (const u of urls.current) URL.revokeObjectURL(u);
	urls.current = [];
}

export function useLocalFolder() {
	const [state, setState] = useState<LocalState>("loading");
	const [name, setName] = useState<string | null>(null);
	const [folders, setFolders] = useState<LocalFolder[]>([]);
	const [error, setError] = useState<string | null>(null);
	const handle = useRef<DirHandle | null>(null);
	const urls = useRef<string[]>([]);

	const load = useCallback(async (dir: DirHandle) => {
		setError(null);
		try {
			const found = await readFolder(dir);
			const byPath = new Map(found.map((f) => [f.entry.path, f.file]));
			const groups = groupLocal(
				dir.name,
				found.map((f) => f.entry),
			);
			const fresh: string[] = [];
			const next: LocalFolder[] = [];
			for (const g of groups) {
				const items: Backdrop[] = [];
				for (const e of g.entries) {
					const fh = byPath.get(e.path);
					const kind = localKind(e.name);
					if (!fh || !kind) continue;
					const url = URL.createObjectURL(await fh.getFile());
					fresh.push(url);
					items.push({
						id: localId(e.path),
						kind,
						url,
						name: displayName(e.name),
						// Videos play once with sound; pictures stay up.
						folderKind: "videos",
					});
				}
				next.push({ id: `local-folder:${g.name}`, name: g.name, items });
			}
			releaseUrls(urls);
			urls.current = fresh;
			setFolders(next);
			setName(dir.name);
			setState("ready");
		} catch {
			setError("Couldn't read that folder. Try Choose folder again.");
			setState("permission");
		}
	}, []);

	useEffect(() => {
		let gone = false;
		(async () => {
			if (!(window as PickerWindow).showDirectoryPicker) {
				setState("unsupported");
				return;
			}
			try {
				const saved = await dbDo<DirHandle | undefined>("readonly", (s) =>
					s.get(KEY),
				);
				if (gone) return;
				if (!saved) {
					setState("none");
					return;
				}
				handle.current = saved;
				setName(saved.name);
				if ((await saved.queryPermission({ mode: "read" })) === "granted")
					await load(saved);
				else setState("permission");
			} catch {
				if (!gone) setState("none");
			}
		})();
		return () => {
			gone = true;
			releaseUrls(urls);
		};
	}, [load]);

	/** Pick (or change) the folder. Needs a tap. */
	const choose = useCallback(async () => {
		const w = window as PickerWindow;
		if (!w.showDirectoryPicker) return;
		try {
			const dir = await w.showDirectoryPicker({
				id: "hc-present-media",
				mode: "read",
				startIn: "documents",
			});
			handle.current = dir;
			await load(dir);
			// Remember it for next time (this computer only).
			await dbDo("readwrite", (s) => s.put(dir, KEY)).catch(() => {});
		} catch {
			// Closed the picker — nothing changes.
		}
	}, [load]);

	/** Chrome asks once per visit (or "every visit" when allowed). Needs a tap. */
	const allow = useCallback(async () => {
		const dir = handle.current;
		if (!dir) return choose();
		if ((await dir.requestPermission({ mode: "read" })) === "granted")
			await load(dir);
	}, [choose, load]);

	/** Pick up files dragged into the folder since. */
	const refresh = useCallback(async () => {
		if (handle.current) await load(handle.current);
	}, [load]);

	const forget = useCallback(async () => {
		await dbDo("readwrite", (s) => s.delete(KEY)).catch(() => {});
		handle.current = null;
		releaseUrls(urls);
		setFolders([]);
		setName(null);
		setState("none");
	}, []);

	return { state, name, folders, error, choose, allow, refresh, forget };
}

export type LocalFolderApi = ReturnType<typeof useLocalFolder>;
