import { useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy, PDFDocumentLoadingTask, RenderTask } from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

export function PdfPreview({
  url,
  pageCount,
  filename = "fax-packet.pdf",
}: {
  url: string | null;
  pageCount: number | null;
  filename?: string;
}) {
  if (!url) {
    return (
      <div className="preview-placeholder">
        <span>Preview</span>
        <p>Your exact fax packet will appear here after preparation.</p>
      </div>
    );
  }
  return (
    <section className="pdf-preview" aria-labelledby="preview-heading">
      <div className="section-heading-row">
        <div>
          <p className="section-kicker">What will be sent</p>
          <h2 id="preview-heading">Final packet</h2>
        </div>
        <span className="page-count">
          {pageCount === null ? "Page count unavailable" : `${pageCount} ${pageCount === 1 ? "page" : "pages"}`}
        </span>
      </div>
      <PacketPages key={url} url={url} pageCount={pageCount} />
      <a href={url} download={filename}>Open or download the PDF</a>
    </section>
  );
}

function PacketPages({ url, pageCount }: { url: string; pageCount: number | null }) {
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [page, setPage] = useState(1);
  const [rendered, setRendered] = useState(0);
  const [failed, setFailed] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let closed = false;
    let task: PDFDocumentLoadingTask | undefined;
    async function load() {
      const { getDocument, GlobalWorkerOptions } = await import("pdfjs-dist");
      if (closed) return;
      GlobalWorkerOptions.workerSrc = workerUrl;
      task = getDocument({
        url,
        useSystemFonts: true,
        wasmUrl: new URL("/pdfjs/wasm/", window.location.origin).href,
        stopAtErrors: true,
      });
      const document = await task.promise;
      if (!closed) setPdf(document);
    }
    void load().catch(() => { if (!closed) setFailed(true); });
    return () => {
      closed = true;
      void task?.destroy();
    };
  }, [url]);

  useEffect(() => {
    if (!pdf) return;
    let closed = false;
    let render: RenderTask | undefined;
    void pdf.getPage(page).then(async (sheet) => {
      if (closed || !canvas.current) return;
      const size = sheet.getViewport({ scale: 1 });
      const viewport = sheet.getViewport({ scale: 1440 / Math.max(size.width, size.height) });
      canvas.current.width = Math.ceil(viewport.width);
      canvas.current.height = Math.ceil(viewport.height);
      render = sheet.render({ canvas: canvas.current, viewport });
      await render.promise;
      if (!closed) setRendered(page);
    }).catch(() => { if (!closed) setFailed(true); });
    return () => {
      closed = true;
      render?.cancel();
    };
  }, [pdf, page]);

  const total = pdf?.numPages ?? pageCount ?? 1;
  if (failed) return <p role="alert">Preview unavailable. Download the PDF to check it before sending.</p>;
  return (
    <>
      <div className="preview-sheet">
        {rendered !== page && <p role="status">Preparing page {page}…</p>}
        <canvas ref={canvas} hidden={rendered !== page} title="Final fax packet preview" aria-label={`Fax preview, page ${page}`} />
      </div>
      {total > 1 && (
        <div className="preview-controls">
          <button type="button" className="button button-secondary" disabled={page === 1 || rendered !== page} onClick={() => setPage(page - 1)}>Previous</button>
          <span aria-live="polite">{page} / {total}</span>
          <button type="button" className="button button-secondary" disabled={page === total || rendered !== page} onClick={() => setPage(page + 1)}>Next</button>
        </div>
      )}
    </>
  );
}
