import { describe, expect, it } from "vitest";
import {
  bearerToken,
  readBoundedJson,
  secureResponse,
  safeErrorMetadata,
} from "@/lib/server/request-security";
const req = (
  body: string,
  headers: Record<string, string> = { "Content-Type": "application/json" },
) => new Request("https://hysto.example/api/chat", { method: "POST", headers, body });
describe("API and response security", () => {
  it("requires an actual bounded bearer scheme", () => {
    expect(bearerToken(req("{}", { Authorization: "Bearer abc.def-123" }))).toBe("abc.def-123");
    expect(bearerToken(req("{}", { Authorization: "Basic abc" }))).toBeNull();
    expect(bearerToken(req("{}", { Authorization: "abc" }))).toBeNull();
    expect(bearerToken(req("{}", { Authorization: "Bearer " + "a".repeat(8192) }))).toBeNull();
  });
  it("rejects unsupported and oversized bodies before parsing, including falsified length", async () => {
    expect(await readBoundedJson(req("{}", { "Content-Type": "text/plain" }), 20)).toMatchObject({
      status: 415,
    });
    expect(
      await readBoundedJson(
        req("{}", { "Content-Type": "application/json", "Content-Length": "100" }),
        20,
      ),
    ).toMatchObject({ status: 413 });
    expect(
      await readBoundedJson(
        req(JSON.stringify("é".repeat(20)), {
          "Content-Type": "application/json",
          "Content-Length": "2",
        }),
        20,
      ),
    ).toMatchObject({ status: 413 });
    expect(await readBoundedJson(req("{"), 20)).toMatchObject({ status: 400 });
    expect(await readBoundedJson(req('{"x":"é"}'), 20)).toEqual({ ok: true, value: { x: "é" } });
  });
  it("protects private responses and preserves the stream and preview allowlist", async () => {
    const response = secureResponse(
      new Response("chunk", { headers: { "Content-Type": "text/event-stream" } }),
      req("{}"),
    );
    expect(response.headers.get("Cache-Control")).toContain("no-store");
    expect(response.headers.get("X-Frame-Options")).toBe("DENY");
    expect(response.headers.get("Content-Security-Policy")).toContain("frame-ancestors 'none'");
    expect(await response.text()).toBe("chunk");
    const preview = secureResponse(
      new Response("ok"),
      new Request("https://id-preview--test.lovableproject.com"),
    );
    expect(preview.headers.get("Content-Security-Policy")).toContain("https://lovable.dev");
    expect(preview.headers.get("X-Frame-Options")).toBeNull();
  });
  it("never logs raw errors and embedded secrets", () => {
    const err = Object.assign(new Error("secret prompt or API key"), {
      status: 429,
      body: "secret",
    });
    expect(safeErrorMetadata(err)).toEqual({ kind: "error", status: 429 });
    expect(JSON.stringify(safeErrorMetadata(err))).not.toContain("secret");
  });
});
