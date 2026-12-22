import {
  Archive,
  ArrowDown,
  ArrowRight,
  AudioLines,
  Check,
  ChevronDown,
  Clock3,
  FileImage,
  FileText,
  Film,
  Github,
  Globe2,
  LockKeyhole,
  Menu,
  Palette,
  ShieldCheck,
  Sparkles,
  UploadCloud,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "./components/ui/button";
import { Card } from "./components/ui/card";
import { BackgroundRemover } from "./components/BackgroundRemover";
import {
  ChristmasGiftDecoration,
  ChristmasLights,
  ChristmasStars,
  ChristmasTreeDecoration,
  SnowfallEffect,
} from "./components/ChristmasDecorations";
import { formatBytes } from "./lib/utils";
import { apiUrl } from "./lib/api";

const categories = [
  {
    name: "Image",
    description: "PNG, JPG, SVG, WEBP",
    icon: FileImage,
    tint: "lavender",
    formats: ".png,.jpg,.jpeg,.webp,.svg,.gif,.bmp,.tiff,.avif,.heic",
  },
  {
    name: "Document",
    description: "PDF, DOCX, XLSX",
    icon: FileText,
    tint: "blue",
    formats: ".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.rtf,.odt,.csv",
  },
  {
    name: "Audio",
    description: "MP3, WAV, FLAC",
    icon: AudioLines,
    tint: "peach",
    formats: ".mp3,.wav,.aac,.flac,.ogg,.m4a",
  },
  {
    name: "Video",
    description: "MP4, MOV, WEBM",
    icon: Film,
    tint: "mint",
    formats: ".mp4,.mkv,.mov,.avi,.webm,.gif",
  },
  {
    name: "Archive",
    description: "ZIP, 7Z, TAR",
    icon: Archive,
    tint: "yellow",
    formats: ".zip,.7z,.tar,.gz",
  },
];

const popularTools = [
  { from: "PNG", to: "JPG", color: "rose" },
  { from: "PDF", to: "Word", color: "blue" },
  { from: "MP4", to: "MP3", color: "violet" },
  { from: "WEBP", to: "PNG", color: "green" },
];

async function downloadTranscriptionPdf(text: string) {
  const pageWidth = 1200;
  const pageHeight = 1697;
  const margin = 110;
  const fontSize = 42;
  const lineHeight = 64;
  const maxLines = Math.floor((pageHeight - margin * 2) / lineHeight);
  const canvas = document.createElement("canvas");
  canvas.width = pageWidth;
  canvas.height = pageHeight;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Your browser could not prepare the PDF.");

  await document.fonts.ready;
  await document.fonts.load(`${fontSize}px "Kantumruy Pro"`);
  context.font = `${fontSize}px "Kantumruy Pro", "Noto Sans Khmer", sans-serif`;

  const segmenterConstructor = (Intl as unknown as {
    Segmenter?: new (locale: string, options: { granularity: "word" }) => {
      segment: (input: string) => Iterable<{ segment: string }>;
    };
  }).Segmenter;
  const segmenter = segmenterConstructor
    ? new segmenterConstructor(/[\u1780-\u17ff]/.test(text) ? "km" : "en", { granularity: "word" })
    : null;
  const lines: string[] = [];
  for (const paragraph of text.split(/\r?\n/)) {
    const parts = segmenter ? Array.from(segmenter.segment(paragraph), (part) => part.segment) : paragraph.split(/(\s+)/);
    let line = "";
    for (const part of parts) {
      if (line && context.measureText(line + part).width > pageWidth - margin * 2) {
        lines.push(line.trimEnd());
        line = part.trimStart();
      } else {
        line += part;
      }
    }
    lines.push(line);
  }

  const pages: Uint8Array[] = [];
  for (let start = 0; start < lines.length; start += maxLines) {
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, pageWidth, pageHeight);
    context.fillStyle = "#172033";
    context.textBaseline = "top";
    lines.slice(start, start + maxLines).forEach((line, index) => {
      context.fillText(line, margin, margin + index * lineHeight);
    });
    const jpeg = await new Promise<Uint8Array>((resolve, reject) => {
      canvas.toBlob(async (blob) => {
        if (!blob) return reject(new Error("Could not render the PDF page."));
        resolve(new Uint8Array(await blob.arrayBuffer()));
      }, "image/jpeg", 0.92);
    });
    pages.push(jpeg);
  }

  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets = [0];
  let byteLength = 0;
  const add = (chunk: Uint8Array) => { chunks.push(chunk); byteLength += chunk.byteLength; };
  const addText = (value: string) => add(encoder.encode(value));
  addText("%PDF-1.4\n");
  const object = (id: number, content: Uint8Array) => {
    offsets[id] = byteLength;
    addText(`${id} 0 obj\n`);
    add(content);
    addText("\nendobj\n");
  };
  object(1, encoder.encode("<< /Type /Catalog /Pages 2 0 R >>"));
  const pageIds = pages.map((_, index) => 3 + index * 3);
  object(2, encoder.encode(`<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pages.length} >>`));
  pages.forEach((jpeg, index) => {
    const pageId = pageIds[index]!;
    const imageId = pageId + 1;
    const contentId = pageId + 2;
    object(pageId, encoder.encode(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /XObject << /Im1 ${imageId} 0 R >> >> /Contents ${contentId} 0 R >>`));
    offsets[imageId] = byteLength;
    addText(`${imageId} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${pageWidth} /Height ${pageHeight} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.byteLength} >>\nstream\n`);
    add(jpeg);
    addText("\nendstream\nendobj\n");
    const contentStream = encoder.encode("q 595.28 0 0 841.89 0 0 cm /Im1 Do Q");
    const contentPrefix = encoder.encode(`<< /Length ${contentStream.byteLength} >>\nstream\n`);
    const contentSuffix = encoder.encode("\nendstream");
    const content = new Uint8Array(contentPrefix.byteLength + contentStream.byteLength + contentSuffix.byteLength);
    content.set(contentPrefix);
    content.set(contentStream, contentPrefix.byteLength);
    content.set(contentSuffix, contentPrefix.byteLength + contentStream.byteLength);
    object(contentId, content);
  });
  const xrefOffset = byteLength;
  addText(`xref\n0 ${offsets.length}\n0000000000 65535 f \n${offsets.slice(1).map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`);
  const pdfBlob = new Blob(chunks, { type: "application/pdf" });
  const url = URL.createObjectURL(pdfBlob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "notiva-transcription.pdf";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function App() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [dragging, setDragging] = useState(false);
  const [activeCategory, setActiveCategory] = useState("All files");
  const [outputFormat, setOutputFormat] = useState("pdf");
  const [busy, setBusy] = useState(false);
  const [sttBusy, setSttBusy] = useState(false);
  const [ttsBusy, setTtsBusy] = useState(false);
  const [result, setResult] = useState("");
  const [error, setError] = useState("");
  const [voiceText, setVoiceText] = useState("");
  const [voiceLang, setVoiceLang] = useState("en");
  const [audioUrl, setAudioUrl] = useState("");
  const [recording, setRecording] = useState(false);
  const [copied, setCopied] = useState(false);
  const [legalModal, setLegalModal] = useState<"privacy" | "terms" | null>(null);
  const [activePage, setActivePage] = useState<"converter" | "background" | "voice" | "stats">(() => window.location.pathname === "/stats" ? "stats" : "converter");
  const [usageStats, setUsageStats] = useState<{
    counts: { conversions: number; backgroundRemovals: number; voiceTranscriptions: number; voiceGenerations: number };
    total: number;
    since: string;
  } | null>(null);
  const [theme, setTheme] = useState<"light" | "dark" | "christmas">(() => {
    const saved = localStorage.getItem("notiva_theme");
    return saved === "dark" || saved === "christmas" ? saved : "light";
  });
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [animationsEnabled, setAnimationsEnabled] = useState<boolean>(() => {
    const saved = localStorage.getItem("notiva_animations");
    return saved === null ? true : saved === "true";
  });
  const recorder = useRef<MediaRecorder | null>(null);
  const recorded = useRef<Blob[]>([]);

  useEffect(() => {
    localStorage.setItem("notiva_theme", theme);
  }, [theme]);

  useEffect(() => {
    localStorage.setItem("notiva_animations", String(animationsEnabled));
  }, [animationsEnabled]);

  useEffect(() => {
    void fetch(apiUrl("/health")).catch(() => {});
  }, []);

  useEffect(() => {
    if (activePage !== "stats") return;
    let cancelled = false;
    const loadStats = async () => {
      try {
        const response = await fetch(apiUrl("/api/usage/stats"));
        if (!response.ok) throw new Error("Usage stats unavailable");
        const data = await response.json();
        if (!cancelled) setUsageStats(data);
      } catch {
        if (!cancelled) setError("Could not load usage stats. Please try again shortly.");
      }
    };
    void loadStats();
    const timer = window.setInterval(() => void loadStats(), 30_000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [activePage]);

  const acceptFiles = (incoming: FileList | File[]) => {
    const nextFiles = Array.from(incoming);
    if (nextFiles.length > 0) setFiles((current) => [...current, ...nextFiles].slice(0, 10));
  };

  const selectedCategory = categories.find((category) => category.name === activeCategory);
  const resetUpload = () => {
    setFiles([]);
    if (inputRef.current) inputRef.current.value = "";
  };

  const transcribe = async (audio?: Blob) => {
    const file = files[0];
    if (!audio && !file) return;
    setSttBusy(true); setError(""); setResult("");
    try {
      const form = new FormData();
      form.append("file", audio ? new File([audio], "recording.webm", { type: audio.type }) : file!);
      form.append("language", voiceLang);
      // Multipart body parser receives language from this header.
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 610_000);
      try {
        const response = await fetch(apiUrl("/api/voice/transcribe"), { method: "POST", headers: { "x-voice-language": voiceLang }, body: form, signal: controller.signal });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error ?? "Transcription failed");
        setResult(data.text);
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") throw new Error("Transcription timed out. Please try a shorter recording.");
        throw e;
      } finally {
        window.clearTimeout(timeoutId);
      }
    } catch (e) { setError(e instanceof Error ? e.message : "Transcription failed"); }
    finally { setSttBusy(false); }
  };
  const synthesize = async () => {
    setTtsBusy(true); setError(""); setAudioUrl("");
    try {
      const response = await fetch(apiUrl("/api/voice/synthesize"), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: voiceText, language: voiceLang, speed: 1 }) });
      if (!response.ok) { const data = await response.json(); throw new Error(data.error ?? "Voice generation failed"); }
      setAudioUrl(URL.createObjectURL(await response.blob()));
    } catch (e) { setError(e instanceof Error ? e.message : "Voice generation failed"); }
    finally { setTtsBusy(false); }
  };
  const convertFile = async () => {
    setBusy(true); setError(""); setResult("");
    try {
      const form = new FormData();
      files.forEach((f) => form.append("file", f));
      form.append("format", outputFormat);
      const response = await fetch(apiUrl("/api/convert"), { method: "POST", body: form });
      if (!response.ok) { const data = await response.json(); throw new Error(data.error ?? "File conversion failed"); }
      const blob = await response.blob(); const url = URL.createObjectURL(blob);
      setResult(url);
    } catch (e) { setError(e instanceof Error ? e.message : "File conversion failed"); }
    finally { setBusy(false); }
  };

  const christmasEnabled = theme === "christmas";
  const themeClass =
    theme === "christmas"
      ? "theme-christmas-light"
      : theme === "dark"
        ? "theme-dark"
        : "theme-light";

  return (
    <div
      data-theme={theme}
      className={`app-shell flex min-h-screen flex-col overflow-x-hidden text-ink transition-colors duration-300 ${themeClass} ${!animationsEnabled ? "no-animations" : ""}`}
    >
      <SnowfallEffect active={christmasEnabled} animate={animationsEnabled} />
      <ChristmasLights active={christmasEnabled} />
      <header className="relative z-10 border-b border-slate-200/70 bg-white/85 backdrop-blur-xl">
        <div className="mx-auto flex h-[76px] max-w-7xl items-center justify-between px-4 sm:px-8 lg:px-12">
          <a href="/" className="flex min-w-0 shrink-0 items-center gap-2.5" aria-label="Notiva Convert home">
            <img src="/notiva-logo.png" alt="" aria-hidden="true" className="size-9 rounded-xl object-contain shadow-md sm:size-10" />
            <span className="whitespace-nowrap text-sm font-extrabold tracking-[-0.5px] text-brand sm:text-[21px]">
              Notiva Convert
            </span>
          </a>
          <nav
            className="hidden items-center gap-6 text-[13px] font-medium text-slate-600 md:flex"
            aria-label="Main navigation"
          >
            <button
              type="button"
              onClick={() => setActivePage("converter")}
              className={`transition hover:text-brand ${activePage === "converter" ? "font-semibold text-brand" : ""}`}
            >
              File Converter
            </button>
            <button
              type="button"
              onClick={() => setActivePage("background")}
              className={`transition hover:text-brand ${activePage === "background" ? "font-semibold text-brand" : ""}`}
            >
              Background Remover
            </button>
            <button
              type="button"
              onClick={() => setActivePage("voice")}
              className={`transition hover:text-brand ${activePage === "voice" ? "font-semibold text-brand" : ""}`}
            >
              Voice Tools
            </button>
          </nav>
          <div className="flex items-center gap-2 sm:gap-3">
            <div className="relative">
              <button
                type="button"
                onClick={() => setAppearanceOpen((o) => !o)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200/80 bg-slate-100/80 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-200/70"
                aria-expanded={appearanceOpen}
                aria-haspopup="menu"
                aria-label="Appearance"
              >
                <Palette size={14} className="text-brand" />
                <span className="hidden sm:inline">Appearance</span>
                <ChevronDown size={13} />
              </button>
              {appearanceOpen && (
                <div
                  role="menu"
                  className="notiva-card absolute right-0 mt-2 w-48 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl z-50"
                >
                  {(
                    [
                      { id: "light", label: "☀️ Light Mode" },
                      { id: "dark", label: "🌙 Dark Mode" },
                      { id: "christmas", label: "🎄 Christmas Mode" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setTheme(opt.id);
                        setAppearanceOpen(false);
                      }}
                      className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs font-medium transition ${
                        theme === opt.id
                          ? "bg-brand/10 text-brand font-semibold"
                          : "hover:bg-slate-100/80"
                      }`}
                    >
                      <span>{opt.label}</span>
                      {theme === opt.id && <Check size={13} />}
                    </button>
                  ))}
                  {christmasEnabled && (
                    <button
                      type="button"
                      onClick={() => setAnimationsEnabled((a) => !a)}
                      className="mt-1 flex w-full items-center justify-between border-t border-slate-200/70 px-2.5 pt-2 pb-1 text-left text-[11px] opacity-80 hover:opacity-100"
                    >
                      <span>❄️ Snowfall</span>
                      <span>{animationsEnabled ? "On" : "Off"}</span>
                    </button>
                  )}
                </div>
              )}
            </div>
            <Button variant="secondary" size="sm" className="hidden sm:inline-flex">
              Sign in <ArrowRight size={14} />
            </Button>
            <Button variant="ghost" size="icon" className="shrink-0 md:hidden" aria-label={mobileNavOpen ? "Close menu" : "Open menu"} aria-expanded={mobileNavOpen} onClick={() => setMobileNavOpen((open) => !open)}>
              <Menu size={20} />
            </Button>
          </div>
        </div>
        {mobileNavOpen && <nav className="mx-auto grid max-w-7xl gap-1 border-t border-slate-200/70 bg-white/95 px-4 py-3 sm:px-8 md:hidden" aria-label="Mobile navigation">{([ ["converter", "File Converter"], ["background", "Background Remover"], ["voice", "Voice Tools"] ] as const).map(([page, label]) => <button key={page} type="button" onClick={() => { setActivePage(page); setMobileNavOpen(false); window.scrollTo({ top: 0, behavior: "smooth" }); }} className={`rounded-xl px-4 py-3 text-left text-sm font-semibold ${activePage === page ? "bg-brand/10 text-brand" : "text-slate-700"}`}>{label}</button>)}</nav>}
      </header>

      <main id="home" className="flex-1">
        {activePage === "stats" && (
          <section className="mx-auto w-full max-w-7xl px-5 py-12 sm:px-8 lg:px-12" aria-labelledby="usage-title">
            <div className="mb-7">
              <p className="section-kicker">COMMUNITY ACTIVITY</p>
              <h1 id="usage-title" className="mt-2 text-3xl font-extrabold tracking-tight text-ink">Tool usage</h1>
              <p className="mt-2 text-sm text-slate-500">Tool requests, including requests that fail during processing.</p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {[
                ["File conversions", usageStats?.counts.conversions],
                ["Background removals", usageStats?.counts.backgroundRemovals],
                ["Speech transcriptions", usageStats?.counts.voiceTranscriptions],
                ["Voices generated", usageStats?.counts.voiceGenerations],
              ].map(([label, count]) => (
                <Card key={String(label)} className="p-5">
                  <p className="text-sm font-medium text-slate-500">{label}</p>
                  <p className="mt-3 text-3xl font-extrabold tabular-nums text-brand">{count === undefined ? "—" : Number(count).toLocaleString()}</p>
                </Card>
              ))}
            </div>
            <Card className="mt-5 p-5">
              <p className="text-sm font-semibold text-ink">{usageStats ? `${usageStats.total.toLocaleString()} tool requests in total` : "Loading totals…"}</p>
              <p className="mt-1 text-xs text-slate-500">Counts are since the current backend process started ({usageStats ? new Date(usageStats.since).toLocaleString() : ""}). They reset when the backend restarts.</p>
            </Card>
            {error && <p role="alert" className="mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
          </section>
        )}
        {activePage === "converter" && (
          <>
            <section className="hero-grid relative mx-auto grid max-w-7xl items-center gap-10 px-5 pb-16 pt-14 sm:px-8 sm:pb-20 sm:pt-20 lg:grid-cols-[1.04fr_.96fr] lg:gap-14 lg:px-12 lg:pb-24 lg:pt-24">
          {christmasEnabled && (
            <>
              <ChristmasTreeDecoration className="pointer-events-none absolute -left-2 bottom-4 hidden w-20 opacity-85 lg:block" />
              <ChristmasGiftDecoration className="pointer-events-none absolute bottom-3 right-6 hidden w-12 opacity-90 sm:block" />
              <ChristmasStars className="pointer-events-none absolute left-10 top-10 hidden w-5 opacity-80 sm:block" />
              <img
                src="/christmas-snowman.png"
                alt=""
                aria-hidden="true"
                className="pointer-events-none absolute bottom-3 right-24 z-10 hidden h-auto w-24 object-contain drop-shadow-lg md:block lg:w-28"
              />
            </>
          )}
          <div className="relative z-[1]">
            <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-brand/10 bg-white px-3.5 py-2 text-[11px] font-semibold tracking-[.04em] text-brand shadow-sm">
              <Sparkles size={14} /> YOUR FILES, READY FOR WHAT&apos;S NEXT
            </div>
            <h1 className="max-w-[650px] text-[45px] font-extrabold leading-[1.08] tracking-[-2.8px] text-ink sm:text-[58px] lg:text-[68px]">
              Every format.
              <br />
              One <span className="hero-word">simple</span> place.
            </h1>
            <p className="mt-6 max-w-[510px] text-[15px] leading-7 text-slate-500 sm:text-base">
              Bring your files. Choose where they need to go. ConvertX makes your everyday file work
              feel effortless.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3 text-xs font-medium text-slate-500">
              <span className="flex items-center gap-2">
                <ShieldCheck className="text-emerald-500" size={16} /> Private by design
              </span>
              <span className="flex items-center gap-2">
                <Clock3 className="text-brand" size={16} /> Quick and easy
              </span>
              <span className="flex items-center gap-2">
                <Globe2 className="text-sky-500" size={16} /> Works everywhere
              </span>
            </div>
          </div>

          <Card
            className={`upload-card relative z-[1] overflow-hidden p-2.5 shadow-soft transition ${dragging ? "border-brand ring-4 ring-brand/10" : ""}`}
          >
            <div
              className="upload-inner flex min-h-[355px] flex-col items-center justify-center rounded-[14px] border border-dashed border-[#d8d6ee] bg-[#fcfbff] px-5 py-8 text-center sm:min-h-[390px]"
              onDragEnter={(event) => {
                event.preventDefault();
                setDragging(true);
              }}
              onDragOver={(event) => event.preventDefault()}
              onDragLeave={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node)) setDragging(false);
              }}
              onDrop={(event) => {
                event.preventDefault();
                setDragging(false);
                acceptFiles(event.dataTransfer.files);
              }}
            >
                  <input
                ref={inputRef}
                className="sr-only"
                type="file"
                multiple
                onClick={(event) => { event.currentTarget.value = ""; }}
                accept={selectedCategory?.formats}
                onChange={(event) => {
                  if (event.target.files) acceptFiles(event.target.files);
                }}
                aria-label="Choose files to prepare for conversion"
              />
              <div className="relative mb-5">
                <div className="absolute -inset-3 rounded-[22px] bg-brand/5 blur-md" />
                <div className="relative grid size-[66px] place-items-center rounded-[20px] bg-brand-pale text-brand">
                  <UploadCloud size={30} strokeWidth={1.8} />
                </div>
                <span className="absolute -right-2 -top-2 grid size-6 place-items-center rounded-full border-2 border-white bg-emerald-100 text-emerald-600">
                  <Check size={13} strokeWidth={3} />
                </span>
              </div>
              {files.length === 0 ? (
                <>
                  <h2 className="text-lg font-bold tracking-[-.35px] text-ink sm:text-xl">
                    Drop your files here
                  </h2>
                  <p className="mt-2 text-sm text-slate-500">
                    or choose from your device to get started
                  </p>
                  <Button className="mt-6 min-w-[160px]" onClick={() => inputRef.current?.click()}>
                    Browse files <ArrowRight size={16} />
                  </Button>
                  <p className="mt-4 text-[11px] text-slate-400">Up to 10 files · Any format</p>
                </>
              ) : (
                <div className="w-full max-w-sm">
                  <h2 className="text-lg font-bold text-ink">
                    Files selected <span className="text-brand">({files.length})</span>
                  </h2>
                  <ul className="mt-4 max-h-36 space-y-2 overflow-auto text-left">
                    {files.map((file, index) => (
                      <li
                        key={`${file.name}-${index}`}
                        className="flex items-center gap-3 rounded-xl border border-slate-100 bg-white px-3 py-2.5"
                      >
                        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-brand-pale text-brand">
                          <FileText size={16} />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-xs font-semibold text-slate-700">
                            {file.name}
                          </span>
                          <span className="text-[10px] text-slate-400">
                            {formatBytes(file.size)}
                          </span>
                        </span>
                        <Check size={15} className="text-emerald-500" />
                        <button
                          type="button"
                          onClick={() => setFiles((curr) => curr.filter((_, i) => i !== index))}
                          className="rounded-md p-1 text-slate-400 transition hover:bg-slate-100 hover:text-red-500"
                          aria-label={`Remove ${file.name}`}
                        >
                          <X size={13} />
                        </button>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-4 text-xs leading-5 opacity-75">
                    Choose your output format below and click Convert File.
                  </p>
                  <label className="mt-3 flex items-center justify-center gap-2 text-xs font-medium">
                    <span>Output format</span>
                    <select
                      value={outputFormat}
                      onChange={(e) => setOutputFormat(e.target.value)}
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold uppercase text-slate-800 shadow-sm focus:border-brand focus:outline-none"
                    >
                      {["pdf", "docx", "xlsx", "csv", "txt", "png", "jpg", "webp", "avif", "gif", "tiff"].map((format) => (
                        <option key={format} value={format}>
                          {format.toUpperCase()}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                    <Button disabled={!files.length || busy} onClick={() => void convertFile()}>
                      {busy ? "Converting…" : "Convert File"}
                    </Button>
                    {result.startsWith("blob:") && (
                      <a
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-500"
                        href={result}
                        download={`${files[0]?.name.replace(/\.[^.]+$/, "") || "converted"}.${outputFormat}`}
                      >
                        <ArrowDown size={14} /> Download {outputFormat.toUpperCase()}
                      </a>
                    )}
                    <Button variant="secondary" size="sm" onClick={resetUpload}>
                      <X size={14} /> Clear files
                    </Button>
                    {result.startsWith("blob:") && outputFormat === "pdf" && <Button variant="secondary" onClick={() => { const link = document.createElement("a"); link.href = result; link.download = `${files[0]?.name.replace(/\.[^.]+$/, "") || "converted"}.pdf`; link.click(); }}>Save PDF</Button>}
                  </div>
                  {error && (
                    <p className="mt-3 rounded-lg bg-red-500/10 px-3 py-2 text-xs font-medium text-red-500">
                      {error}
                    </p>
                  )}
                </div>
              )}
              <div className="mt-7 flex items-center gap-2 text-[10px] font-medium uppercase tracking-[.13em] text-slate-400">
                <span className="h-px w-8 bg-slate-200" /> or select a category{" "}
                <span className="h-px w-8 bg-slate-200" />
              </div>
              <button
                type="button"
                onClick={() =>
                  setActiveCategory(activeCategory === "All files" ? "Image" : "All files")
                }
                className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-brand"
              >
                {activeCategory}
                <ChevronDown size={14} />
              </button>
            </div>
          </Card>
          <div className="pointer-events-none absolute -right-24 top-12 size-80 rounded-full border border-brand/[.06] lg:right-0" />
          <div className="pointer-events-none absolute -right-5 top-24 size-44 rounded-full border border-brand/[.06] lg:right-20" />
        </section>
          </>
        )}

        {activePage === "voice" && (
          <section className="mx-auto grid max-w-7xl min-w-0 grid-cols-1 gap-5 px-5 py-12 sm:px-8 lg:grid-cols-2 lg:px-12" id="voice-tools">
          <Card className="min-w-0 p-6"><p className="section-kicker">VOICE TOOLS</p><h2 className="mt-2 text-xl font-bold">Speech to Text</h2>
            <div className="mt-4 flex flex-wrap gap-3"><select aria-label="Recognition language" value={voiceLang} onChange={e=>setVoiceLang(e.target.value)} className="rounded-lg border px-3 py-2 text-xs font-medium"><option value="km">🇰🇭 Khmer</option><option value="en">🇬🇧 English</option><option value="auto">🌐 Auto Detect</option></select>
              <Button disabled={!files.length || sttBusy || recording} onClick={()=>void transcribe()}>{sttBusy ? "Transcribing…" : "Transcribe file"}</Button>
              <Button variant="secondary" disabled={sttBusy || recording} onClick={async()=>{
                if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") { setError("This browser cannot record audio. Try Chrome or Edge and allow microphone access."); return; }
                try {
                  setError(""); setResult("");
                  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
                  const mr = new MediaRecorder(stream);
                  recorder.current = mr; recorded.current = [];
                  mr.ondataavailable = (event) => { if (event.data.size) recorded.current.push(event.data); };
                  mr.onerror = () => { stream.getTracks().forEach((track) => track.stop()); setRecording(false); setError("Audio recording failed. Please try again."); };
                  mr.onstop = () => { stream.getTracks().forEach((track) => track.stop()); void transcribe(new Blob(recorded.current, { type: mr.mimeType || "audio/webm" })); };
                  mr.start(); setRecording(true);
                } catch (e) { setError(e instanceof Error ? e.message : "Microphone unavailable"); }
              }}>{recording ? "Recording..." : voiceLang === "km" ? "Record Khmer" : "Record"}</Button>
              {recording && <Button variant="secondary" onClick={()=>{setRecording(false);recorder.current?.stop();}}>Stop & transcribe</Button>}
            </div>{recording && <p className="mt-3 text-sm font-medium text-brand" role="status">Recording {voiceLang === "km" ? "Khmer" : "English"}. Tap “Stop &amp; transcribe” when you finish.</p>}{sttBusy && <p className="mt-3 text-sm font-medium text-brand" role="status">Transcribing {voiceLang === "km" ? "Khmer" : "English"}. This can take a little longer while the server starts.</p>}{result && !result.startsWith("blob:") && <><textarea value={result} onChange={e=>setResult(e.target.value)} className="mt-4 min-h-32 w-full rounded-xl border p-3"/><div className="mt-2 flex flex-wrap gap-2"><Button variant="secondary" size="sm" className={`transition ${copied ? "border-emerald-500 bg-emerald-500/15 text-emerald-500" : ""}`} onClick={()=>{void navigator.clipboard.writeText(result); setCopied(true); setTimeout(()=>setCopied(false), 2000);}}>{copied ? <><Check size={14} /> Copied</> : "Copy text"}</Button><Button variant="secondary" size="sm" onClick={() => { setError(""); void downloadTranscriptionPdf(result).catch((e: unknown) => setError(e instanceof Error ? e.message : "Could not download the PDF.")); }}>Download PDF</Button></div></>}
          </Card>
          <Card className="min-w-0 p-6"><p className="section-kicker">VOICE TOOLS</p><h2 className="mt-2 text-xl font-bold">Text to Speech</h2>
            <textarea value={voiceText} onChange={e=>setVoiceText(e.target.value)} placeholder="Type or paste text to speak…" className="mt-4 min-h-32 w-full rounded-xl border p-3"/>
            <div className="mt-3 flex flex-wrap items-center gap-3"><select value={voiceLang} onChange={e=>setVoiceLang(e.target.value)} className="rounded-lg border px-3 py-2"><option value="km">Khmer · km-KH</option><option value="en">English</option></select><Button disabled={!voiceText.trim() || ttsBusy} onClick={()=>void synthesize()}>{ttsBusy?"Generating…":"Generate Voice"}</Button></div>
            {audioUrl && <div className="mt-4"><audio controls src={audioUrl} /><a className="ml-3 text-sm font-semibold text-brand" href={audioUrl} download="voice.wav">Download</a></div>}
          </Card>
          {error && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700 lg:col-span-2">{error}</p>}
        </section>
        )}

        {activePage === "background" && <BackgroundRemover />}

        {activePage === "converter" && (
          <>
          <section className="border-y border-slate-200/70 bg-white/70" id="tools">
          <div className="mx-auto max-w-7xl px-5 py-14 sm:px-8 sm:py-16 lg:px-12">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div>
                <p className="section-kicker">BUILT FOR YOUR WORKFLOW</p>
                <h2 className="mt-2 text-2xl font-bold tracking-[-1px] sm:text-[30px]">
                  Everything you need, in one place
                </h2>
              </div>
              <a
                href="#categories"
                className="inline-flex items-center gap-2 text-sm font-semibold text-brand hover:text-brand-dark"
              >
                Explore all tools <ArrowRight size={15} />
              </a>
            </div>
            <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-5" id="categories">
              {categories.map(({ name, description, icon: Icon, tint }) => (
                <button
                  key={name}
                  type="button"
                  onClick={() => {
                    setActiveCategory(name);
                    inputRef.current?.click();
                  }}
                  className="category-card group rounded-2xl border border-slate-200/80 bg-white p-4 text-left transition hover:-translate-y-1 hover:border-brand/30 hover:shadow-soft focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/15"
                >
                  <span className={`category-icon ${tint}`}>
                    <Icon size={21} strokeWidth={1.8} />
                  </span>
                  <span className="mt-4 flex items-center justify-between">
                    <span className="text-sm font-bold text-ink">{name}</span>
                    <ArrowRight
                      size={15}
                      className="text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-brand"
                    />
                  </span>
                  <span className="mt-1 block text-[11px] text-slate-400">{description}</span>
                </button>
              ))}
            </div>
          </div>
        </section>

        <section
          className="mx-auto max-w-7xl px-5 py-14 sm:px-8 sm:py-16 lg:px-12"
          id="how-it-works"
        >
          <div className="flex items-end justify-between">
            <div>
              <p className="section-kicker">A FEW EVERYDAY FAVORITES</p>
              <h2 className="mt-2 text-2xl font-bold tracking-[-1px] sm:text-[30px]">
                Popular conversions
              </h2>
            </div>
            <span className="hidden text-xs text-slate-400 sm:block">
              Conversion tools are coming soon
            </span>
          </div>
          <div className="mt-7 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {popularTools.map((tool) => (
              <Card
                key={`${tool.from}-${tool.to}`}
                className="flex items-center justify-between px-4 py-4 shadow-none"
              >
                <div className="flex items-center gap-3">
                  <span className={`format-chip ${tool.color}`}>{tool.from}</span>
                  <span className="text-xs text-slate-400">to</span>
                  <span className="format-chip neutral">{tool.to}</span>
                </div>
                <ArrowRight size={16} className="text-slate-300" />
              </Card>
            ))}
          </div>
        </section>

        <section className="mx-auto max-w-7xl px-5 pb-16 sm:px-8 lg:px-12" id="about">
          <div className="trust-panel grid gap-8 rounded-3xl px-6 py-8 sm:px-9 lg:grid-cols-[1fr_auto] lg:items-center lg:px-12 lg:py-10">
            <div>
              <p className="section-kicker text-brand-light">MADE TO FEEL EASY</p>
              <h2 className="mt-3 max-w-xl text-2xl font-bold leading-tight tracking-[-.8px] text-white sm:text-3xl">
                Your files deserve a smoother way forward.
              </h2>
              <p className="mt-3 max-w-lg text-sm leading-6 text-slate-300">
                A clear, calm workspace for all the formats in your day. No clutter. Just the tools
                you need, when you need them.
              </p>
            </div>
            <div className="flex flex-wrap gap-5 text-xs text-slate-300">
              <span className="flex items-center gap-2">
                <LockKeyhole size={15} className="text-emerald-300" /> Private uploads
              </span>
              <span className="flex items-center gap-2">
                <Sparkles size={15} className="text-amber-300" /> Simple by design
              </span>
            </div>
          </div>
        </section>
          </>
        )}
      </main>

      <footer className="border-t border-slate-200/70 bg-white">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-5 py-6 text-xs text-slate-400 sm:flex-row sm:items-center sm:justify-between sm:px-8 lg:px-12">
          <a href="#home" className="flex items-center gap-2 font-bold text-slate-600">
            <img src="/notiva-logo.png" alt="Notiva Convert" className="size-6 rounded-md object-contain" />
            <span className="font-khmer">ស្នាមចារ</span> <span className="text-brand">Notiva Convert</span>
            <span className="ml-1 font-normal text-slate-400">© 2026 VstechGroup · Created by Mr.Samnang</span>
          </a>
          <div className="flex items-center gap-5">
            <a href="/stats" className="hover:text-brand">Usage stats</a>
            <button type="button" onClick={() => setLegalModal("privacy")} className="hover:text-brand">
              Privacy
            </button>
            <button type="button" onClick={() => setLegalModal("terms")} className="hover:text-brand">
              Terms
            </button>
            <a href="https://github.com/SamnangGit1" target="_blank" rel="noreferrer" aria-label="GitHub" className="hover:text-brand">
              <Github size={15} />
            </a>
          </div>
        </div>
      </footer>

      {legalModal && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/60 p-4 backdrop-blur-sm" onClick={() => setLegalModal(null)}>
          <div className="notiva-card w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-ink">
                {legalModal === "privacy" ? "Privacy Policy" : "Terms of Service"}
              </h3>
              <button type="button" onClick={() => setLegalModal(null)} className="rounded-lg p-1 text-slate-400 hover:text-ink" aria-label="Close">
                <X size={18} />
              </button>
            </div>
            <div className="mt-4 space-y-3 text-xs leading-6 text-slate-600">
              {legalModal === "privacy" ? (
                <>
                  <p><strong>ស្នាមចារ Notiva Convert</strong> (by VstechGroup) processes your uploaded files and audio locally on our server only for the requested conversion or transcription.</p>
                  <p>Temporary files are automatically deleted immediately after processing. We do not sell, share, or permanently store your personal files.</p>
                </>
              ) : (
                <>
                  <p>By using <strong>ស្នាមចារ Notiva Convert</strong>, you agree to use the file conversion and voice tools only for lawful content that you own or have permission to process.</p>
                  <p>Service is provided as-is by VstechGroup (Created by Mr.Samnang).</p>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
