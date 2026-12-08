/*! Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ */
import { readFileSync } from "node:fs";
import path from "node:path";
import express from "express";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { registerStorageProxy } from "./_core/storageProxy";

const nativeFetch = globalThis.fetch;

async function withProxy(
  run: (base: string) => Promise<void>,
  mode = "strict_public_only"
) {
  vi.stubEnv("MANUS_STORAGE_GATEWAY_MODE", mode);
  const app = express();
  registerStorageProxy(app);
  const server = app.listen(0);
  try {
    const { port } = server.address() as AddressInfo;
    await run(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("managed storage gateway", () => {
  it("redirects public object keys to a short-lived signed URL", async () => {
    const fetchMock = vi.fn(async () =>
      Response.json({ url: "https://cdn.example/signed" })
    );
    vi.stubGlobal("fetch", fetchMock);
    await withProxy(async base => {
      const res = await nativeFetch(
        `${base}/manus-storage/public/async-images/hero/image-1.webp`,
        { redirect: "manual" }
      );
      expect(res.status).toBe(307);
      expect(res.headers.get("location")).toBe("https://cdn.example/signed");
      expect(res.headers.get("cache-control")).toBe("no-store");
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const signed = String((fetchMock.mock.calls[0] as unknown[])[0]);
    expect(signed).toContain("path=public%2Fasync-images%2Fhero%2Fimage-1.webp");
  });

  it("never exposes private objects or traversal keys", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await withProxy(async base => {
      for (const key of [
        "private/report.pdf",
        "public/../private/report.pdf",
        "public/%2e%2e/private/report.pdf",
        "public//double.webp",
      ]) {
        const res = await nativeFetch(`${base}/manus-storage/${key}`, {
          redirect: "manual",
        });
        expect(res.status, key).toBe(404);
      }
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("fails safely when the storage backend rejects the lookup", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("denied", { status: 403 }))
    );
    await withProxy(async base => {
      const res = await nativeFetch(`${base}/manus-storage/public/missing.webp`, {
        redirect: "manual",
      });
      expect(res.status).toBe(502);
    });
  });

  it("is mounted before the SPA and static handlers", () => {
    const source = readFileSync(
      path.resolve(__dirname, "_core/index.ts"),
      "utf8"
    );
    const mounted = source.indexOf("registerStorageProxy(app)");
    expect(mounted).toBeGreaterThan(-1);
    expect(mounted).toBeLessThan(source.indexOf("setupVite(app, server)"));
    expect(mounted).toBeLessThan(source.indexOf("serveStatic(app)"));
  });
});
