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

describe("POST /api/convert", () => {
  let app: FastifyInstance;
  let samplePng: Buffer;
  let sampleJpg: Buffer;

  beforeAll(async () => {
    app = await buildApp();
    samplePng = await sharp({
      create: { width: 32, height: 32, channels: 4, background: { r: 124, g: 58, b: 237, alpha: 0.5 } },
    })
      .png()
      .toBuffer();
    sampleJpg = await sharp({
      create: { width: 32, height: 32, channels: 3, background: { r: 220, g: 38, b: 38 } },
    })
      .jpeg()
      .toBuffer();
  });

  afterAll(async () => {
    await app.close();
  });

  it("converts PNG to PDF (A4 portrait)", async () => {
    const boundary = "----TestBoundaryPngPdf";
    const payload = buildMultipartBody(boundary, [
      { name: "file", filename: "logo.png", contentType: "image/png", data: samplePng },
      { name: "format", data: "pdf" },
      { name: "pageSize", data: "a4" },
      { name: "orientation", data: "portrait" },
    ]);

    const res = await app.inject({
      method: "POST",
      url: "/api/convert",
      headers: { "content-type": `multipart/form-data; boundary=${boundary}` },
      payload,
    });

    expect(res.statusCode).toBe(200);
    expect(res.headers["content-type"]).toBe("application/pdf");
    expect(res.rawPayload.subarray(0, 5).toString("utf8")).toBe("%PDF-");
  });

  it("converts JPG to PDF", async () => {
    const boundary = "----TestBoundaryJpgPdf";
    const payload = buildMultipartBody(boundary, [
      { name: "file", filename: "photo.jpg", contentType: "image/jpeg", data: sampleJpg },
      { name: "format", data: "pdf" },
    ]);

    const res = await app.inject({
      method: "POST",
      url: "/api/convert",
      headers: { "content-type": `multipart/form-data; boundary=${boundary}` },
      payload,
    });

    expect(res.statusCode).toBe(200);
    expect(res.headers["content-type"]).toBe("application/pdf");
    expect(res.rawPayload.subarray(0, 5).toString("utf8")).toBe("%PDF-");
  });

  it("converts multiple images into one PDF", async () => {
    const boundary = "----TestBoundaryMultiPdf";
    const payload = buildMultipartBody(boundary, [
      { name: "file", filename: "one.png", contentType: "image/png", data: samplePng },
      { name: "file", filename: "two.jpg", contentType: "image/jpeg", data: sampleJpg },
      { name: "format", data: "pdf" },
      { name: "pageSize", data: "letter" },
    ]);

    const res = await app.inject({
      method: "POST",
      url: "/api/convert",
      headers: { "content-type": `multipart/form-data; boundary=${boundary}` },
      payload,
    });

    expect(res.statusCode).toBe(200);
    expect(res.headers["content-type"]).toBe("application/pdf");
    expect(res.rawPayload.subarray(0, 5).toString("utf8")).toBe("%PDF-");
  });

  it("converts PNG to JPG", async () => {
    const boundary = "----TestBoundaryPngJpg";
    const payload = buildMultipartBody(boundary, [
      { name: "file", filename: "logo.png", contentType: "image/png", data: samplePng },
      { name: "format", data: "jpg" },
    ]);

    const res = await app.inject({
      method: "POST",
      url: "/api/convert",
      headers: { "content-type": `multipart/form-data; boundary=${boundary}` },
      payload,
    });

    expect(res.statusCode).toBe(200);
    expect(res.headers["content-type"]).toBe("image/jpeg");
    // JPEG magic bytes FF D8 FF
    expect(res.rawPayload[0]).toBe(0xff);
    expect(res.rawPayload[1]).toBe(0xd8);
    expect(res.rawPayload[2]).toBe(0xff);
  });
});
