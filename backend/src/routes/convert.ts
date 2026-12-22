import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import type { FastifyPluginAsync } from "fastify";
import { PDFDocument } from "pdf-lib";
import sharp, { type FormatEnum } from "sharp";
import { recordUsage } from "./usage.js";

const execFileAsync = promisify(execFile);
const DOC_SCRIPT = path.resolve(process.cwd(), "scripts", "doc_convert.py");

const SUPPORTED_IMAGE_FORMATS = new Set(["png", "jpg", "jpeg", "webp", "avif", "gif", "tiff"]);
const SUPPORTED_DOC_FORMATS = new Set(["pdf", "docx", "xlsx", "csv", "txt"]);
const SUPPORTED_OUTPUT_FORMATS = new Set([...SUPPORTED_IMAGE_FORMATS, ...SUPPORTED_DOC_FORMATS]);

const MIME_MAP: Record<string, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  csv: "text/csv; charset=utf-8",
  txt: "text/plain; charset=utf-8",
};

interface ParsedFile {
  filename: string;
  data: Buffer;
}

interface ParsedMultipart {
  files: ParsedFile[];
  format?: string;
  pageSize?: string;
  orientation?: string;
  margin?: number;
}

function parseMultipartForm(body: Buffer, contentType: string | undefined): ParsedMultipart {
  if (!contentType) return { files: [] };
  const boundaryMatch = /boundary=(?:"([^"]+)"|([^;\s]+))/i.exec(contentType);
  const boundary = boundaryMatch?.[1] ?? boundaryMatch?.[2];
  if (!boundary) return { files: [] };

  const delimiter = Buffer.from(`--${boundary}`);
  const parts: Buffer[] = [];
  let start = body.indexOf(delimiter);

  while (start !== -1) {
    const next = body.indexOf(delimiter, start + delimiter.length);
    if (next === -1) break;
    const part = body.subarray(start + delimiter.length + 2, next - 2);
    if (part.length > 0) parts.push(part);
    start = next;
  }

  const files: ParsedFile[] = [];
  let format: string | undefined;
  let pageSize: string | undefined;
  let orientation: string | undefined;
  let margin: number | undefined;

  for (const part of parts) {
    const headerEnd = part.indexOf("\r\n\r\n");
    if (headerEnd === -1) continue;
    const headerStr = part.subarray(0, headerEnd).toString("utf8");
    const content = part.subarray(headerEnd + 4);

    const nameMatch = /name="([^"]+)"/i.exec(headerStr);
    const fieldName = nameMatch?.[1];
    if (!fieldName) continue;

    if (fieldName === "file") {
      const filenameMatch = /filename="([^"]*)"/i.exec(headerStr);
      if (content.length > 0) {
        files.push({
          filename: filenameMatch?.[1] || "upload",
          data: content,
        });
      }
    } else if (fieldName === "format") {
      format = content.toString("utf8").trim().toLowerCase();
    } else if (fieldName === "pageSize") {
      pageSize = content.toString("utf8").trim().toLowerCase();
    } else if (fieldName === "orientation") {
      orientation = content.toString("utf8").trim().toLowerCase();
    } else if (fieldName === "margin") {
      const parsed = Number(content.toString("utf8").trim());
      if (!Number.isNaN(parsed) && parsed >= 0 && parsed <= 100) {
        margin = parsed;
      }
    }
  }

  return { files, format, pageSize, orientation, margin };
}

function getPageDimensions(
  pageSize: string | undefined,
  orientation: string | undefined,
  imgWidth: number,
  imgHeight: number,
): [number, number] {
  if (pageSize === "a4") {
    return orientation === "landscape" ? [841.89, 595.28] : [595.28, 841.89];
  }
  if (pageSize === "letter") {
    return orientation === "landscape" ? [792, 612] : [612, 792];
  }
  return orientation === "landscape" && imgHeight > imgWidth
    ? [imgHeight, imgWidth]
    : [imgWidth, imgHeight];
}

export const convertRoutes: FastifyPluginAsync = async (app) => {
  app.post("/api/convert", async (request, reply) => {
    const body = request.body;
    if (!Buffer.isBuffer(body)) {
      return reply.status(400).send({ error: "Expected multipart/form-data body" });
    }

    const { files, format, pageSize, orientation, margin = 20 } = parseMultipartForm(
      body,
      request.headers["content-type"],
    );

    if (files.length === 0) {
      return reply.status(400).send({ error: "No file uploaded" });
    }

    const targetFormat = (format || "png").toLowerCase();
    if (!SUPPORTED_OUTPUT_FORMATS.has(targetFormat)) {
      return reply.status(422).send({
        error: `Unsupported output format "${targetFormat}". Supported formats: ${Array.from(SUPPORTED_OUTPUT_FORMATS).join(", ")}`,
      });
    }

    try {
      const firstFile = files[0]!;
      const srcExt = path.extname(firstFile.filename).replace(".", "").toLowerCase();
      const baseName = firstFile.filename.replace(/\.[^.]+$/, "") || "converted";
      const outName = `${baseName}.${targetFormat}`;

      if (
        SUPPORTED_DOC_FORMATS.has(srcExt) ||
        (SUPPORTED_DOC_FORMATS.has(targetFormat) && targetFormat !== "pdf")
      ) {
        const dir = await mkdtemp(path.join(tmpdir(), "notiva-doc-"));
        const inPath = path.join(dir, firstFile.filename || `input.${srcExt || "pdf"}`);
        const outPath = path.join(dir, outName);
        try {
          await writeFile(inPath, firstFile.data);
          await execFileAsync("python", [DOC_SCRIPT, inPath, outPath, targetFormat], {
            timeout: 120000,
          });
          const outBuf = await readFile(outPath);
          recordUsage("conversions");
          return reply
            .header("Content-Type", MIME_MAP[targetFormat] ?? "application/octet-stream")
            .header("Content-Disposition", `attachment; filename="${outName}"`)
            .send(outBuf);
        } finally {
          await rm(dir, { recursive: true, force: true });
        }
      }

      if (targetFormat === "pdf") {
        const pdfDoc = await PDFDocument.create();

        for (const f of files) {
          // Flatten transparency onto white background for clean PDF rendering
          const pngBuffer = await sharp(f.data)
            .flatten({ background: { r: 255, g: 255, b: 255 } })
            .png()
            .toBuffer();
          const pngImage = await pdfDoc.embedPng(pngBuffer);
          const [pageW, pageH] = getPageDimensions(
            pageSize,
            orientation,
            pngImage.width,
            pngImage.height,
          );
          const page = pdfDoc.addPage([pageW, pageH]);

          const pad = pageSize === "a4" || pageSize === "letter" ? margin : 0;
          const maxW = Math.max(1, pageW - pad * 2);
          const maxH = Math.max(1, pageH - pad * 2);
          const scale = Math.min(maxW / pngImage.width, maxH / pngImage.height, 1);
          const drawW = pngImage.width * scale;
          const drawH = pngImage.height * scale;

          page.drawImage(pngImage, {
            x: (pageW - drawW) / 2,
            y: (pageH - drawH) / 2,
            width: drawW,
            height: drawH,
          });
        }

        const pdfBytes = await pdfDoc.save();
        recordUsage("conversions");
        return reply
          .header("Content-Type", "application/pdf")
          .header("Content-Disposition", `attachment; filename="${outName}"`)
          .send(Buffer.from(pdfBytes));
      }

      const sharpFormat = targetFormat === "jpg" ? "jpeg" : targetFormat;
      const converted = await sharp(firstFile.data)
        .toFormat(sharpFormat as keyof FormatEnum)
        .toBuffer();

      recordUsage("conversions");
      return reply
        .header("Content-Type", `image/${sharpFormat}`)
        .header("Content-Disposition", `attachment; filename="${outName}"`)
        .send(converted);
    } catch (err) {
      app.log.error(err, "Conversion failed");
      return reply.status(422).send({
        error: "Could not convert this file. Please upload a valid image (PNG, JPG, WEBP, GIF, AVIF, TIFF).",
      });
    }
  });
};
