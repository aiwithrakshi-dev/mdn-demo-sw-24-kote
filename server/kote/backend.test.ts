/*!
 * Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/
 * mydesignnexus
 */
import { describe, expect, it } from "vitest";
import { inExactScope, isPrivateAddress, redactResponseEvidence, ALLOWED_METHODS } from "../../scanner/safe-scan";

describe("Kote scanner safety", () => {
  it("blocks private, loopback, link-local and metadata IPv4 addresses", () => {
    expect(isPrivateAddress("127.0.0.1")).toBe(true);
    expect(isPrivateAddress("10.0.0.8")).toBe(true);
    expect(isPrivateAddress("169.254.169.254")).toBe(true);
    expect(isPrivateAddress("8.8.8.8")).toBe(false);
  });

  it("keeps requests on the verified origin and base path", () => {
    expect(inExactScope("https://example.com/app/page", "https://example.com", "/app")).toBe(true);
    expect(inExactScope("https://example.com/other", "https://example.com", "/app")).toBe(false);
    expect(inExactScope("https://other.example.com/app", "https://example.com", "/app")).toBe(false);
  });

  it("only exposes read-only request methods", () => {
    expect(ALLOWED_METHODS).toEqual(new Set(["GET", "HEAD", "OPTIONS"]));
    expect(ALLOWED_METHODS.has("POST")).toBe(false);
  });

  it("redacts credential-like values before evidence persistence", () => {
    const redacted = redactResponseEvidence('{"apiKey":"sk-live-secret","phone":"+91 9999999999"}');
    expect(redacted).toContain("apiKey");
    expect(redacted).toContain("[REDACTED]");
    expect(redacted).not.toContain("sk-live-secret");
  });
});
