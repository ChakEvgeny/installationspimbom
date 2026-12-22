import { createHash } from "node:crypto";

export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

export function clientIp(req: Request): string {
  return (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
}

export const clean = (v: unknown, max = 500): string =>
  typeof v === "string" ? v.replace(/\u0000/g, "").trim().slice(0, max) : "";
