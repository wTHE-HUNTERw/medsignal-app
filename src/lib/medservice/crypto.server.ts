import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export const hash = (value: string | Buffer) => createHash("sha256").update(value).digest("hex");
export const sign = (value: string, secret: string) =>
  createHmac("sha256", secret).update(value).digest("base64url");

export function safeEqual(left: string, right: string) {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}
