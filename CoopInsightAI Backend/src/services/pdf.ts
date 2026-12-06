/**
 * ─────────────────────────────────────────────────────────────────────────────
 * ONE PDF ENGINE FOR EVERY DOCUMENT THE SYSTEM HANDS OUT
 * ─────────────────────────────────────────────────────────────────────────────
 *
 * A cooperative's papers are documents: whose they are, the period they cover,
 * figures in tables with totals, somebody's name under them — and, because they
 * are handed to a bank, a sector officer or the RCA, some way to tell a genuine
 * one from a retyped one.
 *
 * Every downloadable thing is described as a `PdfDocumentSpec` and rendered
 * here, so a report, a member's statement and an exported list all carry:
 *
 *   • the CoopInsightAI mark and the issuing body's letterhead
 *   • a document-details panel: scope, period, date and time generated, by whom
 *   • a reference and verification code on every page
 *   • a closing authenticity panel saying how to check it, with a fingerprint
 */

import PDFDocument from "pdfkit";

export type Cell = string | number | null | undefined;

export interface PdfSection {
  title: string;
  /** A line of explanation under the heading. */
  note?: string;
  /** Free text, one paragraph each. */
  paragraphs?: string[];
  /** Label/value pairs, set in two columns. */
  facts?: Array<{ label: string; value: string }>;
  columns?: string[];
  rows?: Cell[][];
  /** A closing row set in bold — the totals. */
  totals?: Cell[];
}

/** The registry entry that makes the document checkable. */
export interface PdfDocumentInfo {
  reference: string;
  verificationCode: string;
  issuedAt: string;
  issuedBy?: string | null;
  issuedByRole?: string | null;
  /** Who the document covers: a cooperative, a sector, the district, a member. */
  scopeLabel?: string | null;
  /** The period covered, as words. */
  period?: string | null;
  fingerprint: string;
  verifyUrl: string;
}

export interface PdfDocumentSpec {
  title: string;
  /** Usually the period covered. */
  subtitle?: string | null;
  /** The letterhead: whose document this is. */
  organisation?: { name: string; lines?: string[] } | null;
  /** Reference, verification code, issuer — see documentRegistry.ts. */
  document?: PdfDocumentInfo;
  /** Extra small print under the title, for documents without a registry entry. */
  meta?: Array<{ label: string; value: string }>;
  /** Opening paragraphs that say what the figures mean. */
  narrative?: string[];
  /** Headline figures, shown as tiles. */
  summary?: Array<{ label: string; value: string }>;
  sections?: PdfSection[];
  /** Titles to sign against, e.g. "President", "Secretary". */
  signatories?: string[];
  /** Footer text; `false` prints no footer at all. */
  footer?: string | false;
}

// The app's palette: forest green, deep green, the gold accent.
const GREEN = "#2D6A4F";
const DEEP = "#1B4332";
const GOLD = "#D4A574";
const INK = "#111827";
const MUTED = "#6B7280";
const RULE = "#D1D5DB";
const BAND = "#F3F4F6";
const TINT = "#EEF5F1";

/**
 * The built-in fonts cover Latin-1. Anything outside it would print as a wrong
 * glyph, so the few symbols the app uses are spelled out and the rest dropped.
 */
function clean(value: Cell): string {
  if (value == null) return "";
  return String(value)
    .replace(/[→➜]/g, "->")
    .replace(/[←]/g, "<-")
    .replace(/[✓✔]/g, "Yes")
    .replace(/[✗✘]/g, "No")
    .replace(/[≥]/g, ">=")
    .replace(/[≤]/g, "<=")
    .replace(/[−]/g, "-")
    .replace(/[μ]/g, "mean")
    .replace(/[σ]/g, "sd")
    .replace(/[Δ]/g, "change")
    .replace(/ /g, " ")
    .replace(/[^\x09\x0A\x0D\x20-\x7E¡-ÿ–—‘’“”•…]/g, "");
}

/** Figures line up on the right; words on the left. */
const isFigure = (v: Cell) =>
  typeof v === "number" || /^(RWF\s*)?[-+]?[\d][\d,]*(\.\d+)?\s*(RWF|%)?$/.test(clean(v).trim());

/** "16 November 2026, 17:42 (Kigali time)" — the moment, not just the day. */
export const kigaliTime = (iso: string) =>
  `${new Date(iso).toLocaleString("en-GB", {
    timeZone: "Africa/Kigali",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })} (Kigali time)`;

/**
 * The CoopInsightAI mark, drawn rather than loaded so no asset can go missing:
 * three overlapping circles — members joining together — on the brand green,
 * with a gold point at the centre where they meet.
 */
function drawLogo(doc: PDFKit.PDFDocument, x: number, y: number, size: number) {
  doc.save();
  doc.roundedRect(x, y, size, size, size * 0.22).fillColor(GREEN).fill();
  const cx = x + size / 2;
  const cy = y + size / 2 + size * 0.02;
  const r = size * 0.2;
  const d = size * 0.13;
  doc.fillOpacity(0.9);
  for (const angle of [-90, 30, 150]) {
    const a = (angle * Math.PI) / 180;
    doc.circle(cx + d * Math.cos(a), cy + d * Math.sin(a), r).lineWidth(size * 0.045).strokeColor("#FFFFFF").stroke();
  }
  doc.fillOpacity(1);
  doc.circle(cx, cy, size * 0.075).fillColor(GOLD).fill();
  doc.restore();
}

export function renderPdf(spec: PdfDocumentSpec): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    // Wide tables read better on a landscape page.
    const widest = Math.max(0, ...(spec.sections ?? []).map((s) => s.columns?.length ?? 0));
    const doc = new PDFDocument({
      size: "A4",
      layout: widest > 6 ? "landscape" : "portrait",
      margins: { top: 44, bottom: 64, left: 48, right: 48 },
      bufferPages: true,
      info: {
        Title: clean(spec.title),
        Author: clean(spec.organisation?.name ?? "CoopInsightAI"),
        Creator: "CoopInsightAI",
        Subject: spec.document ? `Reference ${spec.document.reference}` : clean(spec.title),
      },
    });

    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const left = doc.page.margins.left;
    const width = doc.page.width - doc.page.margins.left - doc.page.margins.right;
    const bottom = () => doc.page.height - doc.page.margins.bottom;
    const ensure = (needed: number) => {
      if (doc.y + needed > bottom()) doc.addPage();
    };
    const info = spec.document;

    // ── Header: the cooperative, the report, the period. Nothing else. ─────
    // Who generated it and when are written at the end of the document; the
    // reference and verification code are in the footer, when there is one.
    doc.y += 6;
    if (spec.organisation) {
      doc.font("Helvetica-Bold").fontSize(10).fillColor(GREEN)
        .text(clean(spec.organisation.name).toUpperCase(), left, doc.y, { width, characterSpacing: 1 });
      doc.moveDown(0.35);
    }
    doc.font("Helvetica-Bold").fontSize(22).fillColor(INK).text(clean(spec.title), left, doc.y, { width });
    const period = info?.period ?? spec.subtitle ?? null;
    if (period) doc.moveDown(0.15).font("Helvetica").fontSize(11).fillColor(MUTED).text(clean(period), { width });
    const madeBy = info
      ? `Generated on ${kigaliTime(info.issuedAt).replace(" (Kigali time)", "")}${info.issuedBy ? ` by ${info.issuedBy}${info.issuedByRole ? `, ${info.issuedByRole}` : ""}` : ""}.`
      : (spec.meta ?? []).map((m) => `${m.label}: ${m.value}`).join("   ·   ");
    // A short gold underline — the one decorative touch, in the app's accent.
    doc.moveDown(0.7);
    doc.moveTo(left, doc.y).lineTo(left + 48, doc.y).lineWidth(2.5).strokeColor(GOLD).stroke();
    doc.moveDown(1.4);

    // ── Headline figures ────────────────────────────────────────────────────
    if (spec.summary?.length) {
      doc.moveDown(0.2);
      const perRow = Math.min(4, spec.summary.length);
      const gap = 8;
      const tileW = (width - gap * (perRow - 1)) / perRow;
      const tileH = 48;
      spec.summary.forEach((item, i) => {
        const col = i % perRow;
        if (col === 0) {
          if (i > 0) doc.y += tileH + gap;
          ensure(tileH + gap);
        }
        const x = left + col * (tileW + gap);
        const y = doc.y;
        doc.roundedRect(x, y, tileW, tileH, 5).fillColor(TINT).fill();
        doc.font("Helvetica").fontSize(8.5).fillColor(MUTED).text(clean(item.label), x + 11, y + 9, { width: tileW - 20, lineBreak: false, ellipsis: true });
        // Shrink a long figure to fit one line rather than wrapping "RWF" off it.
        let size = 15;
        doc.font("Helvetica-Bold");
        while (size > 9 && doc.fontSize(size).widthOfString(clean(item.value)) > tileW - 22) size -= 0.5;
        doc.fontSize(size).fillColor(DEEP).text(clean(item.value), x + 11, y + 23 + (15 - size) / 2, { width: tileW - 20, lineBreak: false });
        doc.y = y;
      });
      doc.y += tileH + 18;
      doc.x = left;
    }

    // ── Words go to the end ─────────────────────────────────────────────────
    // The body is figures and tables. The sentences explaining them — the
    // opening narrative, and any paragraph in a section that also has figures
    // or a table — are gathered into Notes at the bottom. A section made only
    // of text keeps it, or it would be an empty heading.
    const notes: string[] = [...(spec.narrative ?? [])];
    const hasData = (sec: PdfSection) => !!(sec.facts?.length || sec.columns?.length);
    for (const sec of spec.sections ?? []) {
      if (hasData(sec)) for (const p of sec.paragraphs ?? []) notes.push(p);
    }

    // ── Sections ────────────────────────────────────────────────────────────
    const drawTable = (section: PdfSection) => {
      // A column empty in every row (and the totals) is only clutter.
      const keep = (section.columns ?? []).map((_, i) =>
        !(section.rows ?? []).length ||
        (section.rows ?? []).some((r) => clean(r[i]).trim() !== "") ||
        (section.totals ? clean(section.totals[i]).trim() !== "" : false)
      );
      const columns = (section.columns ?? []).filter((_, i) => keep[i]);
      const rows = (section.rows ?? []).map((r) => r.filter((_, i) => keep[i]));
      const totals = section.totals ? section.totals.filter((_, i) => keep[i]) : undefined;
      if (!columns.length) return;

      const fontSize = columns.length > 7 ? 8 : 9.5;
      const pad = 5;

      // Widths follow the content: long text gets room, figures stay narrow.
      const weights = columns.map((heading, i) => {
        const sample = rows.slice(0, 60).map((r) => clean(r[i]).length);
        const longest = Math.max(clean(heading).length, ...sample, 4);
        return Math.min(longest, 42) + 2;
      });
      const total = weights.reduce((a, b) => a + b, 0);
      const widths = weights.map((w) => (w / total) * width);

      // No column narrower than its longest single word — "Remera" must not
      // break into "Remer / a". The room comes from the widest columns.
      const minimums = columns.map((heading, i) => {
        const cells = [heading, ...rows.slice(0, 60).map((r) => r[i])];
        const longestWord = Math.max(
          // A figure ("RWF 1,034,000") is one unit and must not break.
          ...cells.flatMap((c) => (isFigure(c) ? [clean(c)] : clean(c).split(/\s+/))).map((word) =>
            doc.font("Helvetica-Bold").fontSize(fontSize).widthOfString(word)
          ),
          0
        );
        return Math.min(longestWord + pad * 2 + 2, width / 3);
      });
      for (let pass = 0; pass < 3; pass++) {
        const short = widths.reduce((a, w, i) => a + Math.max(0, minimums[i] - w), 0);
        if (short <= 0.5) break;
        widths.forEach((w, i) => { if (w < minimums[i]) widths[i] = minimums[i]; });
        const spare = widths.map((w, i) => Math.max(0, w - minimums[i]));
        const spareTotal = spare.reduce((a, b) => a + b, 0);
        if (spareTotal <= 0) break;
        widths.forEach((_, i) => { widths[i] -= (spare[i] / spareTotal) * short; });
      }
      const right = columns.map((_, i) => rows.length > 0 && rows.slice(0, 40).every((r) => r[i] == null || r[i] === "" || isFigure(r[i])));

      const rowHeight = (cells: Cell[], bold: boolean) => {
        doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(fontSize);
        return Math.max(...cells.map((c, i) => doc.heightOfString(clean(c) || " ", { width: widths[i] - pad * 2 }))) + pad * 2;
      };

      const drawRow = (cells: Cell[], opts: { bold?: boolean; fill?: string; color?: string; topRule?: boolean }) => {
        const h = rowHeight(cells, !!opts.bold);
        const y = doc.y;
        if (opts.fill) doc.rect(left, y, width, h).fillColor(opts.fill).fill();
        if (opts.topRule) doc.moveTo(left, y).lineTo(left + width, y).lineWidth(1).strokeColor(GREEN).stroke();
        let x = left;
        cells.forEach((c, i) => {
          doc.font(opts.bold ? "Helvetica-Bold" : "Helvetica").fontSize(fontSize).fillColor(opts.color ?? INK)
            .text(clean(c), x + pad, y + pad, { width: widths[i] - pad * 2, align: right[i] ? "right" : "left" });
          x += widths[i];
        });
        doc.moveTo(left, y + h).lineTo(left + width, y + h).lineWidth(0.5).strokeColor(RULE).stroke();
        doc.y = y + h;
        doc.x = left;
      };

      const header = () => drawRow(columns, { bold: true, fill: TINT, color: DEEP });

      ensure(rowHeight(columns, true) + 24);
      header();
      rows.forEach((row, index) => {
        const padded = columns.map((_, i) => row[i]);
        if (doc.y + rowHeight(padded, false) > bottom()) {
          doc.addPage();
          header();
        }
        drawRow(padded, {});
      });
      if (totals) {
        const padded = columns.map((_, i) => totals[i]);
        if (doc.y + rowHeight(padded, true) > bottom()) {
          doc.addPage();
          header();
        }
        drawRow(padded, { bold: true, color: DEEP, topRule: true });
      }
      if (!rows.length) {
        doc.font("Helvetica-Oblique").fontSize(9).fillColor(MUTED).text("Nothing recorded for this period.", left, doc.y + 6, { width });
      }
    };

    for (const section of spec.sections ?? []) {
      // A heading never sits alone at the foot of a page: keep room for its
      // first lines, and for a table's header and first rows.
      ensure(section.columns?.length ? 150 : 70);
      doc.moveDown(0.5);
      doc.moveDown(0.4);
      doc.font("Helvetica-Bold").fontSize(13).fillColor(DEEP).text(clean(section.title), left, doc.y, { width });
      doc.moveDown(0.25);
      doc.moveTo(left, doc.y).lineTo(left + width, doc.y).lineWidth(0.6).strokeColor(GREEN).stroke();
      doc.moveDown(0.4);
      if (section.note) doc.font("Helvetica").fontSize(9).fillColor(MUTED).text(clean(section.note), left, doc.y, { width });
      doc.moveDown(0.4);
      doc.x = left;

      for (const paragraph of hasData(section) ? [] : section.paragraphs ?? []) {
        ensure(30);
        doc.font("Helvetica").fontSize(10).fillColor(INK).text(clean(paragraph), left, doc.y, { width, lineGap: 2 });
        doc.moveDown(0.35);
      }

      if (section.facts?.length) {
        const labelW = Math.min(220, width * 0.45);
        for (const fact of section.facts) {
          const h = Math.max(
            doc.font("Helvetica").fontSize(10).heightOfString(clean(fact.value) || " ", { width: width - labelW - 8 }),
            12
          ) + 6;
          ensure(h);
          const y = doc.y;
          doc.font("Helvetica").fontSize(10).fillColor(MUTED).text(clean(fact.label), left, y, { width: labelW });
          doc.font("Helvetica-Bold").fontSize(10).fillColor(INK).text(clean(fact.value), left + labelW + 8, y, { width: width - labelW - 8 });
          doc.moveTo(left, y + h - 2).lineTo(left + width, y + h - 2).lineWidth(0.3).strokeColor(RULE).stroke();
          doc.y = y + h;
          doc.x = left;
        }
        doc.moveDown(0.3);
      }

      drawTable(section);
      doc.moveDown(0.6);
    }

    // ── Notes: every sentence, after the figures ───────────────────────────
    if (notes.length) {
      ensure(80);
      doc.moveDown(0.8);
      doc.font("Helvetica-Bold").fontSize(13).fillColor(DEEP).text("Notes", left, doc.y, { width });
      doc.moveDown(0.25);
      doc.moveTo(left, doc.y).lineTo(left + width, doc.y).lineWidth(0.6).strokeColor(GREEN).stroke();
      doc.moveDown(0.5);
      for (const n of notes) {
        ensure(30);
        doc.font("Helvetica").fontSize(10).fillColor(INK).text(clean(n), left, doc.y, { width, lineGap: 3 });
        doc.moveDown(0.45);
      }
    }

    // ── Signatures ──────────────────────────────────────────────────────────
    if (spec.signatories?.length) {
      ensure(110);
      doc.moveDown(2);
      const n = spec.signatories.length;
      const gap = 24;
      const w = (width - gap * (n - 1)) / n;
      const y = doc.y + 28;
      spec.signatories.forEach((role, i) => {
        const x = left + i * (w + gap);
        doc.moveTo(x, y).lineTo(x + w, y).lineWidth(0.8).strokeColor(INK).stroke();
        doc.font("Helvetica-Bold").fontSize(9).fillColor(INK).text(clean(role), x, y + 5, { width: w });
        doc.font("Helvetica").fontSize(8).fillColor(MUTED).text("Signature and date", x, y + 18, { width: w });
      });
      doc.y = y + 44;
      doc.x = left;
    }

    // ── Who generated it, and when — in words, at the end ──────────────────
    if (madeBy) {
      ensure(30);
      doc.moveDown(1.2);
      doc.font("Helvetica").fontSize(9).fillColor(MUTED).text(clean(madeBy), left, doc.y, { width });
    }

    // ── Footer on every page ────────────────────────────────────────────────
    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i++) {
      doc.switchToPage(i);
      doc.rect(0, 0, doc.page.width, 5).fillColor(GREEN).fill();
      if (spec.footer === false) continue;
      const fy = doc.page.height - doc.page.margins.bottom + 24;
      // Writing below the bottom margin would otherwise start a new page.
      const saved = doc.page.margins.bottom;
      doc.page.margins.bottom = 0;
      doc.moveTo(left, fy - 9).lineTo(left + width, fy - 9).lineWidth(0.5).strokeColor(RULE).stroke();
      const ref = info ? `Ref. ${info.reference}  ·  Verification code ${info.verificationCode}  ·  ${info.verifyUrl.slice(0, info.verifyUrl.lastIndexOf("/"))}` : clean(spec.footer ?? spec.title).slice(0, 80);
      doc.font("Helvetica").fontSize(7.5).fillColor(MUTED).text(ref, left, fy, { width: width * 0.8, lineBreak: false, ellipsis: true });
      doc.font("Helvetica").fontSize(7.5).fillColor(MUTED).text(`Page ${i - range.start + 1} of ${range.count}`, left, fy, { width, align: "right", lineBreak: false });
      doc.page.margins.bottom = saved;
    }

    doc.end();
  });
}

/** A safe file name from a document title. */
export const pdfFileName = (title: string, stamp?: string) =>
  `${clean(title).replace(/[^a-z0-9]+/gi, "-").replace(/^-+|-+$/g, "").toLowerCase().slice(0, 60) || "document"}` +
  `${stamp ? `-${stamp}` : ""}.pdf`;
