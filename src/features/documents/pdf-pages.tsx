"use client";

import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { useEffect, useRef, useState } from "react";
import { toBanglaDigits } from "@/lib/digits";
import type { Bytes } from "@/lib/crypto/bytes";

/** Every page, drawn on this device. An iPhone's own viewer shows only the first page inside an app. */
export function PdfPages({ bytes }: { bytes: Bytes }) {
  const [pdf, setPdf] = useState<PDFDocumentProxy>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let stop: (() => void) | undefined;
    let current = true;
    void (async () => {
      const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
      const assets = `${location.origin}/pdfjs`;
      pdfjs.GlobalWorkerOptions.workerSrc = `${assets}/pdf.worker.min.mjs`;
      const task = pdfjs.getDocument({
        data: bytes.slice(), // the worker takes the bytes away, and Download still needs them
        cMapUrl: `${assets}/cmaps/`,
        standardFontDataUrl: `${assets}/standard_fonts/`,
        wasmUrl: `${assets}/wasm/`,
        iccUrl: `${assets}/iccs/`,
      });
      stop = () => void task.destroy();
      if (!current) return stop();
      const opened = await task.promise;
      if (current) setPdf(opened);
    })().catch(() => current && setFailed(true));
    return () => {
      current = false;
      stop?.();
    };
  }, [bytes]);

  if (failed) {
    return <p className="p-4 text-muted-foreground">এই PDF এখানে দেখানো গেল না। নিচ থেকে নামিয়ে খুলুন।</p>;
  }
  if (!pdf) return <p className="p-4 text-muted-foreground">PDF খুলছে…</p>;
  return (
    <div className="space-y-2">
      {Array.from({ length: pdf.numPages }, (_, i) => (
        <PdfPage key={i} pdf={pdf} number={i + 1} />
      ))}
    </div>
  );
}

const MAX_PIXELS = 8_000_000; // iPhones refuse canvases above 16 million

/** Drawn only when it is close to the screen, and wiped when it is far away again. */
function PdfPage({ pdf, number }: { pdf: PDFDocumentProxy; number: number }) {
  const frame = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [ratio, setRatio] = useState(1.414);
  const [near, setNear] = useState(false);

  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setNear(entry.isIntersecting), { rootMargin: "800px" });
    observer.observe(frame.current!);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!near) return;
    const canvas = canvasRef.current!;
    let task: RenderTask | undefined;
    let current = true;
    void (async () => {
      const page = await pdf.getPage(number);
      const size = page.getViewport({ scale: 1 });
      if (!current) return;
      setRatio(size.height / size.width);
      const wanted = (frame.current!.clientWidth / size.width) * Math.min(window.devicePixelRatio, 3);
      const scale = Math.min(wanted, Math.sqrt(MAX_PIXELS / (size.width * size.height)));
      const viewport = page.getViewport({ scale });
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      task = page.render({ canvas, viewport });
      await task.promise;
    })().catch(() => {
      // Cancelled because the page scrolled away or the document closed.
    });
    return () => {
      current = false;
      task?.cancel();
      canvas.width = canvas.height = 0;
    };
  }, [near, number, pdf]);

  return (
    <div
      ref={frame}
      style={{ aspectRatio: `1 / ${ratio}` }}
      role="img"
      aria-label={`Page ${toBanglaDigits(number)}, মোট ${toBanglaDigits(pdf.numPages)}`}
      className="w-full overflow-hidden border-y bg-white md:border-x"
    >
      <canvas ref={canvasRef} className="size-full" />
    </div>
  );
}
