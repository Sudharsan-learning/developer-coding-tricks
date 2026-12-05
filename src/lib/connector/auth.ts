import { createHash, timingSafeEqual } from "node:crypto";

const digest = (s: string) => createHash("sha256").update(s).digest();

/** True when the request carries `Authorization: Bearer <secret>`. Hashing first keeps the compare constant-time for any length. */
export function hasBearer(req: Request, secret: string | undefined): boolean {
  if (!secret) return false;
  const m = /^Bearer (.+)$/.exec(req.headers.get("authorization") ?? "");
  return !!m && timingSafeEqual(digest(m[1]), digest(secret));
}

/** For clients that can't send headers (claude.ai custom connectors): `?key=<secret>` in the URL. Keep the URL private. */
export function hasKey(req: Request, secret: string | undefined): boolean {
  if (!secret) return false;
  const k = new URL(req.url).searchParams.get("key");
  return !!k && timingSafeEqual(digest(k), digest(secret));
}
