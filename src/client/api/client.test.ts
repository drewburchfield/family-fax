import { afterEach, describe, expect, it, vi } from "vitest";

import { api } from "./client";

afterEach(() => vi.unstubAllGlobals());

describe("Family Fax API client", () => {
  it("keeps resource IDs inside their path segment", async () => {
    const fetcher = vi.fn<typeof fetch>(async () => Response.json({}));
    vi.stubGlobal("fetch", fetcher);
    await api.cancelNumberRelease("line/one?#");
    expect(fetcher.mock.calls[0]?.[0]).toBe("/api/numbers/line%2Fone%3F%23/cancel-release");
    await expect(api.releaseNumber("..")).rejects.toThrow(/invalid resource/i);
    await expect(api.getFax("..")).rejects.toThrow(/invalid resource/i);
    expect(fetcher).toHaveBeenCalledOnce();
  });

  it("preserves cancellation while reading an error response", async () => {
    const controller = new AbortController();
    const response = new Response(null, { status: 503 });
    vi.spyOn(response, "json").mockImplementation(async () => {
      controller.abort();
      throw controller.signal.reason;
    });
    vi.stubGlobal("fetch", async () => response);
    await expect(api.getFax("fax-1", controller.signal)).rejects.toMatchObject({ name: "AbortError" });
  });

  it("uses the direction-neutral fax email retry endpoint", async () => {
    const fetcher = vi.fn<typeof fetch>(async (input) => {
      expect(String(input)).toBe("/api/faxes/fax-1/retry-email");
      return Response.json({ faxJobId: "fax-1", kind: "outbound_delivered", state: "delivered" });
    });
    vi.stubGlobal("fetch", fetcher);

    await api.retryEmail("fax-1");

    expect(fetcher).toHaveBeenCalledOnce();
  });

  it("encodes Unicode document names into an ASCII-safe request header", async () => {
    const fetcher = vi.fn<typeof fetch>(async (_input, init) => {
      const value = new Headers(init?.headers).get("X-Document-Name");
      expect(value).toBe(encodeURIComponent("scan-📠.pdf"));
      expect(decodeURIComponent(value!)).toBe("scan-📠.pdf");
      return Response.json({ id: "document-1" });
    });
    vi.stubGlobal("fetch", fetcher);

    await api.uploadDocument("fax-1", "document-1", new Blob(["%PDF-1.7"], {
      type: "application/pdf",
    }), {
      kind: "original",
      sha256: "digest",
      displayName: "scan-📠.pdf",
      pageCount: 1,
    });

    expect(fetcher).toHaveBeenCalledOnce();
  });
});
