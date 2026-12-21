import type { FastifyInstance } from "fastify";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";

function buildMultipartBody(
  boundary: string,
  parts: Array<{ name: string; filename?: string; contentType?: string; data: Buffer | string }>,
): Buffer {
  const chunks: Buffer[] = [];
  for (const part of parts) {
    chunks.push(Buffer.from(`--${boundary}\r\n`));
    if (part.filename) {
      chunks.push(
        Buffer.from(
          `Content-Disposition: form-data; name="${part.name}"; filename="${part.filename}"\r\nContent-Type: ${part.contentType ?? "application/octet-stream"}\r\n\r\n`,
        ),
      );
    } else {
      chunks.push(Buffer.from(`Content-Disposition: form-data; name="${part.name}"\r\n\r\n`));
    }
    chunks.push(typeof part.data === "string" ? Buffer.from(part.data) : part.data);
    chunks.push(Buffer.from("\r\n"));
  }
  chunks.push(Buffer.from(`--${boundary}--\r\n`));
  return Buffer.concat(chunks);
}

describe("Background Remover API", () => {
  let app: FastifyInstance;
  let sampleJpg: Buffer;

  beforeAll(async () => {
    app = await buildApp();
    sampleJpg = await sharp({
      create: { width: 64, height: 64, channels: 3, background: { r: 220, g: 38, b: 38 } },
    })
      .jpeg()
      .toBuffer();
  });

  afterAll(async () => {
    await app.close();
  });

  it("GET /api/background/health reports rembg availability", async () => {
    const res = await app.inject({ method: "GET", url: "/api/background/health" });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.model).toBe("u2netp");
    expect(typeof body.dependenciesInstalled).toBe("boolean");
    expect(typeof body.modelFileAvailable).toBe("boolean");
    expect(body.available).toBe(body.dependenciesInstalled && body.modelFileAvailable);
  }, 20000);

  it("rejects invalid image data with 422 before model inference", async () => {
    const boundary = "----InvalidBoundaryBg";
    const payload = buildMultipartBody(boundary, [
      { name: "file", filename: "notes.txt", contentType: "text/plain", data: "not an image" },
    ]);
    const res = await app.inject({
      method: "POST",
      url: "/api/background/remove",
      headers: { "content-type": `multipart/form-data; boundary=${boundary}` },
      payload,
    });
    expect(res.statusCode).toBe(422);
    expect(res.json().error).toMatch(/readable PNG, JPG, JPEG, or WEBP/i);
  });

  it("rejects an oversized upload with 413", async () => {
    const boundary = "----OversizedBoundaryBg";
    const payload = buildMultipartBody(boundary, [
      { name: "file", filename: "huge.jpg", contentType: "image/jpeg", data: Buffer.alloc(20 * 1024 * 1024 + 1) },
    ]);
    const res = await app.inject({
      method: "POST",
      url: "/api/background/remove",
      headers: { "content-type": `multipart/form-data; boundary=${boundary}` },
      payload,
    });
    expect(res.statusCode).toBe(413);
    expect(res.json().error).toMatch(/under 20 MB/i);
  });

  it("returns a transparent PNG when the configured model is ready", async () => {
    const health = await app.inject({ method: "GET", url: "/api/background/health" });
    if (!health.json().available) {
      const boundary = "----ModelUnavailableBoundary";
      const payload = buildMultipartBody(boundary, [
        { name: "file", filename: "photo.jpg", contentType: "image/jpeg", data: sampleJpg },
        { name: "format", data: "png" },
      ]);
      const res = await app.inject({
        method: "POST",
        url: "/api/background/remove",
        headers: { "content-type": `multipart/form-data; boundary=${boundary}` },
        payload,
      });
      expect(res.statusCode).toBe(503);
      expect(res.json().error).toMatch(/model weights/i);
      return;
    }

    const boundary = "----TestBoundaryBg";
    const payload = buildMultipartBody(boundary, [
      { name: "file", filename: "photo.jpg", contentType: "image/jpeg", data: sampleJpg },
      { name: "format", data: "png" },
    ]);

    const res = await app.inject({
      method: "POST",
      url: "/api/background/remove",
      headers: { "content-type": `multipart/form-data; boundary=${boundary}` },
      payload,
    });

    expect(res.statusCode).toBe(200);
    expect(res.headers["content-type"]).toBe("image/png");
    const meta = await sharp(res.rawPayload).metadata();
    expect(meta.format).toBe("png");
    expect(meta.hasAlpha).toBe(true);
  }, 120000);

  it.each([
    { format: "jpeg", mime: "image/jpeg", extension: "jpg" },
    { format: "png", mime: "image/png", extension: "png" },
    { format: "webp", mime: "image/webp", extension: "webp" },
  ])("accepts a valid $format upload", async ({ format, mime, extension }) => {
    const input = await sharp({
      create: { width: 24, height: 24, channels: 3, background: { r: 20, g: 180, b: 120 } },
    })
      .toFormat(format as "jpeg" | "png" | "webp")
      .toBuffer();
    const boundary = `----Valid${format}Boundary`;
    const payload = buildMultipartBody(boundary, [
      { name: "file", filename: `photo.${extension}`, contentType: mime, data: input },
      { name: "format", data: "png" },
    ]);
    const res = await app.inject({
      method: "POST",
      url: "/api/background/remove",
      headers: { "content-type": `multipart/form-data; boundary=${boundary}` },
      payload,
    });
    if (res.statusCode === 503) {
      expect(res.json().error).toMatch(/dependencies|model weights/i);
    } else {
      expect(res.statusCode).toBe(200);
      expect(res.headers["content-type"]).toBe("image/png");
    }
  });
});
