import {
  ArrowDown,
  Eraser,
  Hand,
  ImagePlus,
  Paintbrush,
  Redo2,
  RotateCcw,
  Sparkles,
  Undo2,
  UploadCloud,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { formatBytes } from "../lib/utils";
import { apiUrl } from "../lib/api";
import { Button } from "./ui/button";
import { Card } from "./ui/card";

type BgMode = "transparent" | "white" | "black" | "custom" | "gradient";
type ToolMode = "pan" | "erase" | "restore";

const MAX_HISTORY = 30;

export function BackgroundRemover() {
  const inputRef = useRef<HTMLInputElement>(null);
  const requestInFlightRef = useRef(false);
  const workCanvasRef = useRef<HTMLCanvasElement>(null);
  const origCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const aiSnapshotRef = useRef<ImageData | null>(null);

  const [file, setFile] = useState<File | null>(null);
  const [originalUrl, setOriginalUrl] = useState("");
  const [resultUrl, setResultUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [slider, setSlider] = useState(50);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [bgMode, setBgMode] = useState<BgMode>("transparent");
  const [customColor, setCustomColor] = useState("#7c3aed");

  const [tool, setTool] = useState<ToolMode>("pan");
  const [brushSize, setBrushSize] = useState(32);
  const [softness, setSoftness] = useState(30);
  const [history, setHistory] = useState<ImageData[]>([]);
  const [historyIdx, setHistoryIdx] = useState(-1);
  const [cursorPos, setCursorPos] = useState<{ x: number; y: number } | null>(null);

  const drawingRef = useRef(false);
  const lastPtRef = useRef<{ x: number; y: number } | null>(null);
  const panStartRef = useRef<{ x: number; y: number; px: number; py: number } | null>(null);

  const onSelectFile = (f: File | undefined) => {
    if (!f) return;
    const extension = f.name.toLowerCase().split(".").pop();
    const allowedTypes = ["image/png", "image/jpeg", "image/webp"];
    if (!allowedTypes.includes(f.type) && !["png", "jpg", "jpeg", "webp"].includes(extension ?? "")) {
      setError("Please select a PNG, JPG, JPEG, or WEBP image.");
      return;
    }
    if (f.size > 20 * 1024 * 1024) {
      setError("Image is too large. Please upload an image under 20 MB.");
      return;
    }
    setFile(f);
    const url = URL.createObjectURL(f);
    setOriginalUrl(url);
    setResultUrl("");
    setError("");
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setSlider(50);
    setHistory([]);
    setHistoryIdx(-1);

    const img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas");
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      c.getContext("2d")?.drawImage(img, 0, 0);
      origCanvasRef.current = c;
    };
    img.src = url;
  };

  const pushHistory = useCallback((snap: ImageData) => {
    setHistory((prev) => {
      const next = prev.slice(0, historyIdx + 1);
      next.push(snap);
      if (next.length > MAX_HISTORY) next.shift();
      setHistoryIdx(next.length - 1);
      return next;
    });
  }, [historyIdx]);

  const undo = useCallback(() => {
    if (historyIdx <= 0 || !workCanvasRef.current) return;
    const nextIdx = historyIdx - 1;
    const ctx = workCanvasRef.current.getContext("2d");
    if (ctx && history[nextIdx]) {
      ctx.putImageData(history[nextIdx], 0, 0);
      setHistoryIdx(nextIdx);
    }
  }, [history, historyIdx]);

  const redo = useCallback(() => {
    if (historyIdx >= history.length - 1 || !workCanvasRef.current) return;
    const nextIdx = historyIdx + 1;
    const ctx = workCanvasRef.current.getContext("2d");
    if (ctx && history[nextIdx]) {
      ctx.putImageData(history[nextIdx], 0, 0);
      setHistoryIdx(nextIdx);
    }
  }, [history, historyIdx]);

  const resetEdits = () => {
    if (!workCanvasRef.current || !aiSnapshotRef.current) return;
    const ctx = workCanvasRef.current.getContext("2d");
    if (!ctx) return;
    ctx.putImageData(aiSnapshotRef.current, 0, 0);
    pushHistory(aiSnapshotRef.current);
  };

  useEffect(() => {
    if (!resultUrl) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      const k = e.key.toLowerCase();
      if (k === "e") setTool("erase");
      else if (k === "r") setTool("restore");
      else if (k === "h") setTool("pan");
      else if (e.key === "[") setBrushSize((s) => Math.max(5, s - 5));
      else if (e.key === "]") setBrushSize((s) => Math.min(200, s + 5));
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [resultUrl, undo, redo]);

  const removeBackground = async () => {
    if (!file || requestInFlightRef.current) return;
    requestInFlightRef.current = true;
    setBusy(true);
    setError("");
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("format", "png");
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 130_000);
      let res: Response;
      try {
        res = await fetch(apiUrl("/api/background/remove"), { method: "POST", body: form, signal: controller.signal });
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") {
          throw new Error("Background removal timed out. Please try a smaller image or try again later.");
        }
        throw new Error("Cannot reach the background processing service. Please try again shortly.");
      } finally {
        window.clearTimeout(timeoutId);
      }
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        const statusMessage = res.status === 413
          ? "This image is too large for the processing service. Please use an image under 20 MB."
          : res.status === 422 || res.status === 400
            ? "Please upload a valid PNG, JPG, JPEG, or WEBP image."
            : data.error ?? `Background removal failed (HTTP ${res.status}). Please try again later.`;
        throw new Error(data.error || statusMessage);
      }
      const contentType = res.headers.get("content-type") ?? "";
      if (!contentType.startsWith("image/")) throw new Error("The processing service returned an invalid image result.");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      setResultUrl(url);

      const img = new Image();
      img.onload = () => {
        const canvas = workCanvasRef.current;
        if (!canvas) return;
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0);
        const snap = ctx.getImageData(0, 0, canvas.width, canvas.height);
        aiSnapshotRef.current = snap;
        setHistory([snap]);
        setHistoryIdx(0);
      };
      img.src = url;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Background removal failed");
    } finally {
      requestInFlightRef.current = false;
      setBusy(false);
    }
  };

  const toCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = workCanvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const paintDot = (x: number, y: number) => {
    const canvas = workCanvasRef.current;
    const orig = origCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const r = brushSize / 2;
    const innerR = r * (1 - softness / 100);

    if (tool === "erase") {
      ctx.save();
      ctx.globalCompositeOperation = "destination-out";
      const grad = ctx.createRadialGradient(x, y, innerR, x, y, r);
      grad.addColorStop(0, "rgba(0,0,0,1)");
      grad.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (tool === "restore" && orig) {
      const tmp = document.createElement("canvas");
      const size = Math.ceil(r * 2 + 2);
      tmp.width = size;
      tmp.height = size;
      const tctx = tmp.getContext("2d");
      if (!tctx) return;
      const sx = x - r;
      const sy = y - r;
      tctx.drawImage(orig, sx, sy, size, size, 0, 0, size, size);
      tctx.globalCompositeOperation = "destination-in";
      const grad = tctx.createRadialGradient(r, r, innerR, r, r, r);
      grad.addColorStop(0, "rgba(0,0,0,1)");
      grad.addColorStop(1, "rgba(0,0,0,0)");
      tctx.fillStyle = grad;
      tctx.beginPath();
      tctx.arc(r, r, r, 0, Math.PI * 2);
      tctx.fill();
      ctx.drawImage(tmp, sx, sy);
    }
  };

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!resultUrl) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    if (tool === "pan") {
      panStartRef.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y };
      return;
    }
    drawingRef.current = true;
    const pt = toCanvasPoint(e);
    lastPtRef.current = pt;
    paintDot(pt.x, pt.y);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const containerRect = e.currentTarget.parentElement?.getBoundingClientRect();
    if (containerRect) {
      setCursorPos({ x: e.clientX - containerRect.left, y: e.clientY - containerRect.top });
    }
    if (tool === "pan" && panStartRef.current) {
      setPan({
        x: panStartRef.current.px + (e.clientX - panStartRef.current.x),
        y: panStartRef.current.py + (e.clientY - panStartRef.current.y),
      });
      return;
    }
    if (!drawingRef.current || !lastPtRef.current) return;
    const pt = toCanvasPoint(e);
    const dx = pt.x - lastPtRef.current.x;
    const dy = pt.y - lastPtRef.current.y;
    const dist = Math.hypot(dx, dy);
    const step = Math.max(2, brushSize * 0.2);
    for (let d = step; d <= dist; d += step) {
      paintDot(lastPtRef.current.x + (dx * d) / dist, lastPtRef.current.y + (dy * d) / dist);
    }
    paintDot(pt.x, pt.y);
    lastPtRef.current = pt;
  };

  const onPointerUp = () => {
    panStartRef.current = null;
    if (!drawingRef.current) return;
    drawingRef.current = false;
    lastPtRef.current = null;
    const canvas = workCanvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (canvas && ctx) {
      pushHistory(ctx.getImageData(0, 0, canvas.width, canvas.height));
    }
  };

  const downloadAs = async (fmt: "png" | "webp" | "jpg") => {
    const srcCanvas = workCanvasRef.current;
    if (!srcCanvas) return;

    const canvas = document.createElement("canvas");
    canvas.width = srcCanvas.width;
    canvas.height = srcCanvas.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    if (bgMode === "white" || (fmt === "jpg" && bgMode === "transparent")) {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    } else if (bgMode === "black") {
      ctx.fillStyle = "#000000";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    } else if (bgMode === "custom") {
      ctx.fillStyle = customColor;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    } else if (bgMode === "gradient") {
      const grad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
      grad.addColorStop(0, "#7c3aed");
      grad.addColorStop(1, "#ec4899");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }

    ctx.drawImage(srcCanvas, 0, 0);
    const mime = fmt === "webp" ? "image/webp" : fmt === "jpg" ? "image/jpeg" : "image/png";
    const dataUrl = canvas.toDataURL(mime, 0.95);
    const a = document.createElement("a");
    const base = file?.name.replace(/\.[^.]+$/, "") || "image";
    a.href = dataUrl;
    a.download = `${base}-no-bg.${fmt}`;
    a.click();
  };

  const previewBgStyle: React.CSSProperties =
    bgMode === "white"
      ? { backgroundColor: "#ffffff" }
      : bgMode === "black"
        ? { backgroundColor: "#000000" }
        : bgMode === "custom"
          ? { backgroundColor: customColor }
          : bgMode === "gradient"
            ? { background: "linear-gradient(135deg, #7c3aed, #ec4899)" }
            : {
                backgroundImage:
                  "linear-gradient(45deg, #e2e8f0 25%, transparent 25%), linear-gradient(-45deg, #e2e8f0 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #e2e8f0 75%), linear-gradient(-45deg, transparent 75%, #e2e8f0 75%)",
                backgroundSize: "16px 16px",
                backgroundPosition: "0 0, 0 8px, 8px -8px, -8px 0",
              };

  return (
    <section id="background-remover" className="mx-auto max-w-7xl px-5 py-10 sm:px-8 lg:px-12">
      <Card className="notiva-card p-6 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="section-kicker flex items-center gap-1.5">
              <Sparkles size={13} /> AI BACKGROUND REMOVER
            </p>
            <h2 className="mt-1 text-2xl font-bold text-ink">Remove Image Background</h2>
            <p className="mt-1 text-xs text-slate-500">
              Fast AI background removal. Upload PNG, JPG, or WEBP and refine with Erase & Restore brushes.
            </p>
          </div>
          {file && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setFile(null);
                setOriginalUrl("");
                setResultUrl("");
                setError("");
                if (inputRef.current) inputRef.current.value = "";
              }}
            >
              <X size={14} /> Clear image
            </Button>
          )}
        </div>

        {!file ? (
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              onSelectFile(e.dataTransfer.files[0]);
            }}
            className="upload-inner mt-6 flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 px-6 py-12 text-center"
          >
            <input
              ref={inputRef}
              type="file"
              accept=".png,.jpg,.jpeg,.webp"
              className="sr-only"
              onChange={(e) => onSelectFile(e.target.files?.[0])}
            />
            <span className="grid size-14 place-items-center rounded-2xl bg-brand/10 text-brand">
              <UploadCloud size={26} />
            </span>
            <p className="mt-4 text-sm font-semibold text-ink">Drop an image here to remove its background</p>
            <p className="mt-1 text-xs text-slate-500">Supports PNG, JPG, JPEG, WEBP</p>
            <Button className="mt-5" onClick={() => inputRef.current?.click()}>
              <ImagePlus size={16} /> Browse Image
            </Button>
          </div>
        ) : (
          <div className="mt-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/70 px-4 py-3 text-xs">
              <div>
                <span className="font-semibold text-ink">{file.name}</span>{" "}
                <span className="text-slate-400">({formatBytes(file.size)})</span>
              </div>
              <Button disabled={busy} onClick={() => void removeBackground()}>
                {busy ? <span className="size-4 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden="true" /> : <Sparkles size={15} />} {busy ? "Removing… please wait" : "Remove Background"}
              </Button>
            </div>

            {resultUrl && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/70 bg-slate-50/70 px-3 py-2.5 text-xs">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setTool("pan")}
                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 font-medium transition ${
                      tool === "pan" ? "bg-brand text-white shadow-sm" : "bg-white text-slate-700 hover:bg-slate-100"
                    }`}
                    title="Pan (H)"
                  >
                    <Hand size={14} /> Pan
                  </button>
                  <button
                    type="button"
                    onClick={() => setTool("erase")}
                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 font-medium transition ${
                      tool === "erase" ? "bg-brand text-white shadow-sm" : "bg-white text-slate-700 hover:bg-slate-100"
                    }`}
                    title="Erase (E)"
                  >
                    <Eraser size={14} /> Erase
                  </button>
                  <button
                    type="button"
                    onClick={() => setTool("restore")}
                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 font-medium transition ${
                      tool === "restore" ? "bg-brand text-white shadow-sm" : "bg-white text-slate-700 hover:bg-slate-100"
                    }`}
                    title="Restore (R)"
                  >
                    <Paintbrush size={14} /> Restore
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <label className="flex items-center gap-1.5">
                    <span>Size {brushSize}px</span>
                    <input
                      type="range"
                      min={5}
                      max={200}
                      value={brushSize}
                      onChange={(e) => setBrushSize(Number(e.target.value))}
                      className="w-20 accent-violet-600"
                    />
                  </label>
                  <label className="flex items-center gap-1.5">
                    <span>Soft {softness}%</span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={softness}
                      onChange={(e) => setSoftness(Number(e.target.value))}
                      className="w-20 accent-violet-600"
                    />
                  </label>
                </div>

                <div className="flex items-center gap-1.5">
                  <button type="button" onClick={undo} disabled={historyIdx <= 0} className="rounded-lg border bg-white p-1.5 text-slate-700 disabled:opacity-40" title="Undo (Ctrl+Z)"><Undo2 size={14} /></button>
                  <button type="button" onClick={redo} disabled={historyIdx >= history.length - 1} className="rounded-lg border bg-white p-1.5 text-slate-700 disabled:opacity-40" title="Redo (Ctrl+Shift+Z)"><Redo2 size={14} /></button>
                  <button type="button" onClick={resetEdits} className="rounded-lg border bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100">Reset edits</button>
                </div>
              </div>
            )}

            {resultUrl && (
              <p className="text-[11px] text-slate-500">
                Tip: Erase to remove unwanted areas, Restore to bring back parts of your image. Shortcuts: E (Erase), R (Restore), H (Pan), [ / ] (Size).
              </p>
            )}

            {error && (
              <p className="rounded-xl bg-red-500/10 px-4 py-2.5 text-xs font-medium text-red-500">
                {error}
              </p>
            )}

            <div className="relative overflow-hidden rounded-2xl border border-slate-200/70" style={previewBgStyle}>
              <div
                className="relative mx-auto flex max-h-[440px] min-h-[280px] touch-none items-center justify-center overflow-hidden p-4"
                onPointerLeave={() => setCursorPos(null)}
              >
                {!resultUrl ? (
                  <img
                    src={originalUrl}
                    alt="Original"
                    style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}
                    className="max-h-[380px] w-auto object-contain"
                  />
                ) : (
                  <canvas
                    ref={workCanvasRef}
                    onPointerDown={onPointerDown}
                    onPointerMove={onPointerMove}
                    onPointerUp={onPointerUp}
                    onPointerCancel={onPointerUp}
                    style={{
                      transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                      cursor: tool === "pan" ? "grab" : "none",
                    }}
                    className="max-h-[380px] w-auto object-contain"
                  />
                )}

                {resultUrl && (
                  <div
                    className="pointer-events-none absolute inset-0 overflow-hidden"
                    style={{ clipPath: `inset(0 ${100 - slider}% 0 0)` }}
                  >
                    <div className="flex h-full w-full items-center justify-center p-4">
                      <img
                        src={originalUrl}
                        alt="Original"
                        style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}
                        className="max-h-[380px] w-auto object-contain"
                      />
                    </div>
                  </div>
                )}

                {resultUrl && tool !== "pan" && cursorPos && (
                  <div
                    className="pointer-events-none absolute rounded-full border-2 border-violet-600 bg-violet-500/15"
                    style={{
                      left: cursorPos.x,
                      top: cursorPos.y,
                      width: brushSize * zoom,
                      height: brushSize * zoom,
                      transform: "translate(-50%, -50%)",
                    }}
                  />
                )}
              </div>

              {resultUrl && (
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/70 bg-white/90 px-4 py-2.5 text-xs text-slate-700 backdrop-blur">
                  <label className="flex flex-1 items-center gap-2">
                    <span className="font-semibold">Before / After</span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={slider}
                      onChange={(e) => setSlider(Number(e.target.value))}
                      className="w-full max-w-xs accent-violet-600"
                    />
                  </label>
                  <div className="flex items-center gap-1.5">
                    <button type="button" onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))} className="rounded-lg border p-1.5 hover:bg-slate-100" aria-label="Zoom out"><ZoomOut size={14} /></button>
                    <button type="button" onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); }} className="rounded-lg border p-1.5 hover:bg-slate-100" aria-label="Reset zoom"><RotateCcw size={14} /></button>
                    <button type="button" onClick={() => setZoom((z) => Math.min(2.5, z + 0.25))} className="rounded-lg border p-1.5 hover:bg-slate-100" aria-label="Zoom in"><ZoomIn size={14} /></button>
                  </div>
                </div>
              )}
            </div>

            {resultUrl && (
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-semibold text-slate-500">Background:</span>
                  {(["transparent", "white", "black", "gradient", "custom"] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setBgMode(m)}
                      className={`rounded-lg border px-2.5 py-1 capitalize transition ${
                        bgMode === m ? "border-brand bg-brand/10 font-semibold text-brand" : "border-slate-200 hover:bg-slate-100"
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                  {bgMode === "custom" && (
                    <input
                      type="color"
                      value={customColor}
                      onChange={(e) => setCustomColor(e.target.value)}
                      aria-label="Custom background color"
                      className="h-7 w-9 cursor-pointer rounded border p-0.5"
                    />
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button size="sm" onClick={() => void downloadAs("png")}><ArrowDown size={14} /> PNG</Button>
                  <Button size="sm" variant="secondary" onClick={() => void downloadAs("webp")}><ArrowDown size={14} /> WEBP</Button>
                  <Button size="sm" variant="secondary" onClick={() => void downloadAs("jpg")}><ArrowDown size={14} /> JPG</Button>
                </div>
              </div>
            )}
          </div>
        )}
      </Card>
    </section>
  );
}
