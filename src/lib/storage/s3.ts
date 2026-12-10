// File storage over the S3 protocol (docs/07 § 3.3). Production uses
// Supabase Storage's S3 connection with storage-only access keys (not the
// Supabase service key). Buckets are private: the browser uploads and
// downloads with short-lived signed links made here after a permission
// check (small uploads like photos go through the server — see putObject), and the database stores object keys only — never URLs.
//
// Env (Vercel → Settings → Environment Variables):
//   STORAGE_ENDPOINT          https://<project-ref>.storage.supabase.co/storage/v1/s3
//   STORAGE_REGION            the project's region, e.g. us-east-1
//   STORAGE_ACCESS_KEY_ID     from Supabase → Storage → S3 access keys
//   STORAGE_SECRET_ACCESS_KEY (same place; secret)
//   STORAGE_PRIVATE_BUCKET    e.g. people-photos
// When any is missing, storage is "off": photo upload is hidden and
// everyone shows initials.

import "server-only";
import {
	DeleteObjectCommand,
	GetObjectCommand,
	HeadObjectCommand,
	PutObjectCommand,
	S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

type StorageConfig = {
	endpoint: string;
	region: string;
	accessKeyId: string;
	secretAccessKey: string;
	bucket: string;
};

export function storageConfig(
	env: Record<string, string | undefined> = process.env,
): StorageConfig | null {
	const endpoint = env.STORAGE_ENDPOINT?.trim();
	const accessKeyId = env.STORAGE_ACCESS_KEY_ID?.trim();
	const secretAccessKey = env.STORAGE_SECRET_ACCESS_KEY?.trim();
	const bucket = env.STORAGE_PRIVATE_BUCKET?.trim();
	if (!endpoint || !accessKeyId || !secretAccessKey || !bucket) return null;
	return {
		endpoint,
		region: env.STORAGE_REGION?.trim() || "us-east-1",
		accessKeyId,
		secretAccessKey,
		bucket,
	};
}

export function isStorageConfigured(): boolean {
	return storageConfig() !== null;
}

let cached: { key: string; client: S3Client } | null = null;

function client(cfg: StorageConfig): S3Client {
	const key = `${cfg.endpoint}|${cfg.region}|${cfg.accessKeyId}`;
	if (cached?.key !== key) {
		cached = {
			key,
			client: new S3Client({
				endpoint: cfg.endpoint,
				region: cfg.region,
				forcePathStyle: true,
				credentials: {
					accessKeyId: cfg.accessKeyId,
					secretAccessKey: cfg.secretAccessKey,
				},
			}),
		};
	}
	return cached.client;
}

function requireConfig(): StorageConfig {
	const cfg = storageConfig();
	if (!cfg) throw new Error("File storage is not configured.");
	return cfg;
}

/**
 * Upload a small object from the server. Used for profile photos, which the
 * phone shrinks to ~150 KB first (and caps at 900 KB), so passing them
 * through a server action is cheap and avoids browser-to-storage CORS setup.
 * Larger files use signUpload (signed browser uploads) instead.
 */
export async function putObject(
	key: string,
	body: Uint8Array,
	contentType: string,
): Promise<void> {
	const cfg = requireConfig();
	await client(cfg).send(
		new PutObjectCommand({
			Bucket: cfg.bucket,
			Key: key,
			Body: body,
			ContentType: contentType,
		}),
	);
}

/**
 * Signed GET link, valid for a few minutes. `downloadAs` makes the browser
 * save the file under that name instead of opening it inline.
 */
export async function signDownload(
	key: string,
	expiresIn = 600,
	downloadAs?: string,
): Promise<string> {
	const cfg = requireConfig();
	return getSignedUrl(
		client(cfg),
		new GetObjectCommand({
			Bucket: cfg.bucket,
			Key: key,
			...(downloadAs
				? {
						ResponseContentDisposition: `attachment; filename="${downloadAs}"; filename*=UTF-8''${encodeURIComponent(downloadAs)}`,
					}
				: {}),
		}),
		{ expiresIn },
	);
}

/**
 * Signed PUT link so the browser uploads a larger file straight to storage
 * (group resources, docs/07 § 41) — the bytes never pass through our
 * server. The type and exact size are part of the signature.
 */
export async function signUpload(
	key: string,
	contentType: string,
	size: number,
	expiresIn = 600,
): Promise<string> {
	const cfg = requireConfig();
	return getSignedUrl(
		client(cfg),
		new PutObjectCommand({
			Bucket: cfg.bucket,
			Key: key,
			ContentType: contentType,
			ContentLength: size,
		}),
		{ expiresIn, signableHeaders: new Set(["content-type", "content-length"]) },
	);
}

/** Size and type of a stored object, or null when it isn't there. */
export async function headObject(
	key: string,
): Promise<{ size: number; contentType: string | null } | null> {
	const cfg = requireConfig();
	try {
		const r = await client(cfg).send(
			new HeadObjectCommand({ Bucket: cfg.bucket, Key: key }),
		);
		return { size: r.ContentLength ?? 0, contentType: r.ContentType ?? null };
	} catch {
		return null;
	}
}

export async function objectExists(key: string): Promise<boolean> {
	const cfg = requireConfig();
	try {
		await client(cfg).send(
			new HeadObjectCommand({ Bucket: cfg.bucket, Key: key }),
		);
		return true;
	} catch {
		return false;
	}
}

export async function deleteObject(key: string): Promise<void> {
	const cfg = requireConfig();
	try {
		await client(cfg).send(
			new DeleteObjectCommand({ Bucket: cfg.bucket, Key: key }),
		);
	} catch (err) {
		console.error("[storage] delete failed", { key, err });
	}
}
