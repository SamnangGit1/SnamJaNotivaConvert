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
    expect(body.available).toBe(true);
    expect(body.model).toBe("u2net");
  }, 20000);

  it("POST /api/background/remove returns a transparent PNG", async () => {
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
});
