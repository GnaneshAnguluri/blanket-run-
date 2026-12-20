import { randomUUID } from "node:crypto";
import jpeg from "jpeg-js";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { Problem } from "./domain.ts";
import type { SendClient } from "./cognito.ts";

export const MAX_PHOTO_BYTES = 5242880;
export const SAFE_SEGMENT = /^[\w-]{1,64}$/;

const MAX_EXPIRES_SECONDS = 300;
const JPEG_REENCODE_QUALITY = 82;

export type SignUrlFn = (
  client: any,
  command: any,
  options?: { expiresIn?: number; signableHeaders?: Set<string> },
) => Promise<string>;

function clampExpiresIn(expiresIn: number | undefined): number {
  if (typeof expiresIn !== "number" || !Number.isFinite(expiresIn)) {
    return MAX_EXPIRES_SECONDS;
  }
  return Math.min(MAX_EXPIRES_SECONDS, Math.max(1, Math.floor(expiresIn)));
}

function assertSafeSegment(value: unknown, label: string): string {
  if (typeof value !== "string" || !SAFE_SEGMENT.test(value)) {
    throw new Problem(`Invalid ${label}`, 422);
  }
  return value;
}

export interface PresignPhotoUploadParams {
  bucket: string;
  org: string;
  city: string;
  site: string;
  ownerSub: string;
  kind: "lot" | "delivery";
  size: number;
  contentType: string;
  expiresIn?: number;
}

export async function presignPhotoUpload(
  client: SendClient,
  params: PresignPhotoUploadParams,
  signFn: SignUrlFn = getSignedUrl,
): Promise<{ key: string; photoId: string; url: string; expiresIn: number }> {
  if (params.kind !== "lot" && params.kind !== "delivery") {
    throw new Problem("Invalid upload kind", 422);
  }
  if (params.contentType !== "image/jpeg") {
    throw new Problem("Only JPEG images are allowed", 422);
  }
  if (
    !Number.isInteger(params.size) ||
    params.size < 1 ||
    params.size > MAX_PHOTO_BYTES
  ) {
    throw new Problem("Invalid image size", 422);
  }

  const org = assertSafeSegment(params.org, "organization");
  const city = assertSafeSegment(params.city, "city");
  const site = assertSafeSegment(params.site, "site");
  const ownerSub = assertSafeSegment(params.ownerSub, "owner");
  const expiresIn = clampExpiresIn(params.expiresIn);

  const photoId = randomUUID();
  const key = `raw/${org}/${city}/${site}/${ownerSub}/${photoId}.jpg`;
  const url = await signFn(
    client,
    new PutObjectCommand({
      Bucket: params.bucket,
      Key: key,
      ContentType: "image/jpeg",
      ContentLength: params.size,
    }),
    {
      expiresIn,
      signableHeaders: new Set(["content-type", "content-length"]),
    },
  );

  return { key, photoId, url, expiresIn };
}

export function validateRawKeyOwnership(
  key: string,
  org: string,
  city: string,
  ownerSub: string,
): boolean {
  if (typeof key !== "string") return false;
  if (
    !SAFE_SEGMENT.test(org) ||
    !SAFE_SEGMENT.test(city) ||
    !SAFE_SEGMENT.test(ownerSub)
  ) {
    return false;
  }
  if (key.includes("..") || key.includes("\\")) return false;
  if (!key.startsWith(`raw/${org}/${city}/`) || !key.endsWith(".jpg")) {
    return false;
  }

  const parts = key.split("/");
  if (parts.length !== 6) return false;
  const [prefix, keyOrg, keyCity, site, keyOwner, file] = parts;
  if (prefix !== "raw" || keyOrg !== org || keyCity !== city) return false;
  if (!SAFE_SEGMENT.test(site)) return false;
  if (keyOwner !== ownerSub) return false;
  if (!file.endsWith(".jpg") || !SAFE_SEGMENT.test(file.slice(0, -4))) {
    return false;
  }
  return true;
}

export interface ReencodePhotoParams {
  bucket: string;
  rawKey: string;
  expectedOrg: string;
  expectedCity: string;
  expectedOwnerSub: string;
  deleteRaw?: boolean;
}

export async function deleteRawPhoto(
  client: SendClient,
  bucket: string,
  rawKey: string,
): Promise<void> {
  try {
    await client.send(
      new DeleteObjectCommand({
        Bucket: bucket,
        Key: rawKey,
      }),
    );
  } catch {
    // Lifecycle rule expires raw/ objects after 1 day if delete fails.
  }
}

export async function reencodePhotoToClean(
  client: SendClient,
  params: ReencodePhotoParams,
): Promise<{ cleanKey: string; site: string }> {
  if (
    !validateRawKeyOwnership(
      params.rawKey,
      params.expectedOrg,
      params.expectedCity,
      params.expectedOwnerSub,
    )
  ) {
    throw new Problem("Wrong upload owner", 403);
  }

  const site = params.rawKey.split("/")[3];
  let object: any;
  try {
    object = await client.send(
      new GetObjectCommand({
        Bucket: params.bucket,
        Key: params.rawKey,
      }),
    );
  } catch (err: any) {
    if (
      err?.name === "NoSuchKey" ||
      err?.Code === "NoSuchKey" ||
      err?.$metadata?.httpStatusCode === 404
    ) {
      throw new Problem("Uploaded photo not found. Please upload again.", 404);
    }
    throw err;
  }

  if (
    !object?.Body ||
    typeof object.ContentLength !== "number" ||
    object.ContentLength < 1 ||
    object.ContentLength > MAX_PHOTO_BYTES
  ) {
    await (object?.Body?.destroy?.() ?? object?.Body?.cancel?.());
    throw new Problem("Invalid image", 422);
  }

  const rawBytes: Uint8Array = await object.Body.transformToByteArray();
  if (rawBytes.byteLength < 1 || rawBytes.byteLength > MAX_PHOTO_BYTES) {
    throw new Problem("Invalid image", 422);
  }

  let image: { data: Uint8Array; width: number; height: number };
  try {
    image = jpeg.decode(rawBytes, {
      maxResolutionInMP: 3,
      maxMemoryUsageInMB: 128,
    });
  } catch {
    throw new Problem("Invalid JPEG image", 422);
  }

  const safe = jpeg.encode(
    { data: image.data, width: image.width, height: image.height },
    JPEG_REENCODE_QUALITY,
  );
  const cleanKey = params.rawKey.replace(/^raw\//, "clean/");

  await client.send(
    new PutObjectCommand({
      Bucket: params.bucket,
      Key: cleanKey,
      ContentType: "image/jpeg",
      Body: safe.data,
    }),
  );

  if (params.deleteRaw !== false) {
    await deleteRawPhoto(client, params.bucket, params.rawKey);
  }

  return { cleanKey, site };
}

export interface PresignPhotoViewParams {
  bucket: string;
  cleanKey: string;
  expectedOrg: string;
  expectedCity: string;
  expiresIn?: number;
}

export async function presignPhotoView(
  client: SendClient,
  params: PresignPhotoViewParams,
  signFn: SignUrlFn = getSignedUrl,
): Promise<{ url: string; expiresIn: number }> {
  const key = params.cleanKey;
  if (
    !SAFE_SEGMENT.test(params.expectedOrg) ||
    !SAFE_SEGMENT.test(params.expectedCity) ||
    typeof key !== "string" ||
    key.includes("..") ||
    key.includes("\\") ||
    !key.startsWith(`clean/${params.expectedOrg}/${params.expectedCity}/`) ||
    !key.endsWith(".jpg")
  ) {
    throw new Problem("Unknown photo", 403);
  }

  const parts = key.split("/");
  if (parts.length < 5 || parts.length > 6) {
    throw new Problem("Unknown photo", 403);
  }
  const fileBase = parts[parts.length - 1].slice(0, -4);
  if (
    !SAFE_SEGMENT.test(fileBase) ||
    parts.slice(3, -1).some((seg) => !SAFE_SEGMENT.test(seg))
  ) {
    throw new Problem("Unknown photo", 403);
  }

  const expiresIn = clampExpiresIn(params.expiresIn);
  const url = await signFn(
    client,
    new GetObjectCommand({
      Bucket: params.bucket,
      Key: key,
    }),
    { expiresIn },
  );

  return { url, expiresIn };
}
