/*!
 * Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/
 * mydesignnexus
 */
import type { Request } from "express";
function internalProxy(req: Request): boolean {
  const address = (req.socket.remoteAddress || "").replace(/^::ffff:/, "");
  return (
    address === "::1" ||
    address === "127.0.0.1" ||
    /^10\./.test(address) ||
    /^192\.168\./.test(address) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(address)
  );
}
export function sameRequestOrigin(req: Request): boolean {
  if (!["POST", "PUT", "PATCH", "DELETE"].includes(req.method)) return true;
  try {
    const source =
      req.get("origin") ||
      (req.get("referer") ? new URL(req.get("referer")!).origin : "");
    if (!source || source === "null") return false;
    const origin = new URL(source).origin;
    const forwarded = internalProxy(req)
      ? req.get("x-forwarded-host")?.split(",").at(-1)?.trim()
      : undefined;
    const host = forwarded || req.get("host");
    const proto =
      (internalProxy(req)
        ? req.get("x-forwarded-proto")?.split(",").at(-1)?.trim()
        : undefined) || req.protocol;
    if (!host || !["http", "https"].includes(proto)) return false;
    const expected = new URL(`${proto}://${host}`);
    if (expected.username || expected.password) return false;
    if (origin === expected.origin) return true;
    if (process.env.APP_URL && origin === new URL(process.env.APP_URL).origin)
      return true;
    return false;
  } catch {
    return false;
  }
}
