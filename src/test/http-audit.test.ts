import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/medservice/store.server", () => ({
  Store: class {
    async ping() {}
  },
}));
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.resetModules();
});
describe("HTTP configuration and URL regression checks", () => {
  it("returns security headers on binary downloads too", async () => {
    vi.stubEnv("APP_SIGNING_SECRET", "test-only-signing-secret-at-least-32-characters");
    const { Service } = await import("@/lib/medservice/service.server");
    vi.spyOn(Service.prototype, "download").mockResolvedValue({
      mimeType: "image/png",
      bytes: Buffer.from("png"),
    });
    const { handleApi } = await import("@/lib/medservice/http.server");
    const id = "11111111-1111-4111-8111-111111111111";
    const path = `service-requests/${id}/attachments/${id}`;
    const response = await handleApi(
      new Request("https://test/api/v1/" + path, { headers: { "x-case-token": "test" } }),
      path,
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("referrer-policy")).toBe("no-referrer");
    expect(response.headers.get("content-type")).toBe("image/png");
  });
  it("does not execute unrelated recovery jobs while listing the queue", async () => {
    vi.stubEnv("APP_SIGNING_SECRET", "test-only-signing-secret-at-least-32-characters");
    const { Service } = await import("@/lib/medservice/service.server");
    const recovery = vi.spyOn(Service.prototype, "recoverPending");
    vi.spyOn(Service.prototype, "list").mockResolvedValue({ items: [], limit: 25, offset: 0 });
    const { handleApi } = await import("@/lib/medservice/http.server");
    const response = await handleApi(
      new Request("https://test/api/v1/service-requests", {
        headers: { authorization: "Bearer demo-coordinador" },
      }),
      "service-requests",
    );
    expect(response.status).toBe(200);
    expect(recovery).not.toHaveBeenCalled();
  });
  it("keeps liveness healthy and readiness JSON/503 without a signing secret", async () => {
    vi.stubEnv("APP_SIGNING_SECRET", "");
    const { handleApi } = await import("@/lib/medservice/http.server");
    const healthy = await handleApi(new Request("https://test/api/v1/healthz"), "healthz");
    expect(healthy.status).toBe(200);
    expect(await healthy.json()).toEqual({ status: "ok" });
    const readiness = await handleApi(new Request("https://test/api/v1/readyz"), "readyz");
    expect(readiness.status).toBe(503);
    expect(readiness.headers.get("content-type")).toContain("application/json");
    expect((await readiness.json()).error.code).toBe("CONFIG_UNAVAILABLE");
  });
  it("handles literal percent identifiers without decoding them a second time", async () => {
    vi.stubEnv("APP_SIGNING_SECRET", "test-only-signing-secret-at-least-32-characters");
    const { handleApi } = await import("@/lib/medservice/http.server");
    for (const path of ["devices/by-serial/%ZZ", "public/devices/%E0%A4%A"]) {
      const response = await handleApi(new Request("https://test/api/v1/" + path), path);
      expect(response.status).toBeGreaterThanOrEqual(400);
      expect(response.status).toBeLessThan(500);
      expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    }
  });
  it("disables demo credentials instead of exposing them in an unconfigured production mode", async () => {
    vi.stubEnv("APP_SIGNING_SECRET", "test-only-signing-secret-at-least-32-characters");
    vi.stubEnv("MEDSIGNAL_DEMO_ENABLED", "false");
    const { handleApi } = await import("@/lib/medservice/http.server");
    const response = await handleApi(
      new Request("https://test/api/v1/session", {
        headers: { authorization: "Bearer demo-admin" },
      }),
      "session",
    );
    expect(response.status).toBe(503);
    expect((await response.json()).error.code).toBe("PRODUCTION_AUTH_REQUIRED");
  });
});
