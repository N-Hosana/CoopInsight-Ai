
/**
 * A stored report, shown on screen the way the PDF prints it: the mark, the
 * issuing body, the title, the period and who generated it (no details box,
 * by, reference, verification code), the headline tiles, the sections, and the
 * note on how to check it. One layout, so what someone reads on screen is
 * recognisably the document they will be handed.
 */

export interface ReportSection {
  title: string;
  note?: string;
  paragraphs?: string[];
  facts?: Array<{ label: string; value: string }>;
  columns?: string[];
  rows?: Array<Array<string | number | null>>;
  totals?: Array<string | number | null>;
}

export interface ReportContent {
  title: string;
  type: string;
  cooperativeName: string | null;
  cooperative?: { name: string; lines: string[] } | null;
  periodFrom: string | null;
  periodTo: string | null;
  generatedAt: string;
  preparedBy?: string | null;
  preparedByRole?: string | null;
  scopeLabel?: string | null;
  narrative?: string[];
  summary: Array<{ label: string; value: string }>;
  sections: ReportSection[];
  signatories?: string[];
}

export interface DocumentInfo {
  reference: string;
  verificationCode: string;
  issuedAt: string;
  issuedBy?: string | null;
  issuedByRole?: string | null;
  scopeLabel?: string | null;
  period?: string | null;
}

export const longDate = (v: string | null | undefined) =>
  v ? new Date(v).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) : "—";

export const dateTime = (v: string | null | undefined) =>
  v
    ? new Date(v).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })
    : "—";

const isFigure = (v: unknown) => typeof v === "number" || /^(RWF\s*)?[-+]?\d[\d,]*(\.\d+)?\s*%?$/.test(String(v ?? "").trim());

export function DocumentView({ content, document }: { content: ReportContent; document?: DocumentInfo | null }) {
  const period =
    content.periodFrom && content.periodTo
      ? `${longDate(content.periodFrom)} to ${longDate(content.periodTo)}`
      : `Position as at ${longDate(content.generatedAt)}`;
  const org = content.cooperative ?? (content.cooperativeName ? { name: content.cooperativeName, lines: [] } : null);
  // Sentences live at the end: the narrative, and paragraphs from any section
  // that also has figures or a table. A text-only section keeps its words.
  const hasData = (sec: ReportSection) => !!(sec.facts?.length || sec.columns?.length);
  const notes = [
    ...(content.narrative ?? []),
    ...content.sections.filter(hasData).flatMap((sec) => sec.paragraphs ?? []),
  ];

  return (
    <article className="space-y-7 border-t-[5px] border-[#2D6A4F] pt-6 text-gray-900">
      {/* The cooperative, the report, the period. Who made it is at the end. */}
      <header>
        {org && <p className="text-xs font-bold uppercase tracking-[0.12em] text-[#2D6A4F]">{org.name}</p>}
        <h2 className="mt-1.5 text-3xl font-bold leading-tight">{content.title}</h2>
        <p className="mt-1 text-gray-500">{period}</p>
        <div className="mt-4 h-[3px] w-12 rounded-full bg-[#D4A574]" />
      </header>

      {/* The figures first; the sentences explain them. */}
      {content.summary.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {content.summary.map((item) => (
            <div key={item.label} className="rounded-lg bg-[#EEF5F1] px-4 py-3">
              <p className="text-xs text-gray-500">{item.label}</p>
              <p className="mt-1 text-xl font-bold tabular-nums text-[#1B4332]">{item.value}</p>
            </div>
          ))}
        </div>
      )}


      {content.sections.map((section) => (
        <section key={section.title}>
          <h3 className="border-b border-[#2D6A4F] pb-1.5 text-lg font-semibold text-[#1B4332]">{section.title}</h3>
          {section.note && <p className="mt-1 text-xs text-gray-500">{section.note}</p>}
          {(hasData(section) ? [] : section.paragraphs ?? []).map((p, i) => (
            <p key={i} className="mt-2 text-sm leading-relaxed text-gray-800">{p}</p>
          ))}
          {section.facts && section.facts.length > 0 && (
            <dl className="mt-2 grid gap-x-8 text-sm sm:grid-cols-2">
              {section.facts.map((f) => (
                <div key={f.label} className="flex justify-between gap-4 border-b border-gray-100 py-1.5">
                  <dt className="text-gray-500">{f.label}</dt>
                  <dd className="text-right font-semibold">{f.value}</dd>
                </div>
              ))}
            </dl>
          )}
          {section.columns && section.columns.length > 0 && (
            <div className="mt-3 max-h-[26rem] overflow-auto">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-[#EEF5F1] text-[#1B4332]">
                  <tr>
                    {section.columns.map((c, i) => (
                      <th key={i} className="whitespace-nowrap px-3 py-2 text-left text-xs font-semibold">{c}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {(section.rows ?? []).length === 0 ? (
                    <tr>
                      <td colSpan={section.columns.length} className="px-3 py-4 text-center text-gray-500">
                        Nothing recorded for this period.
                      </td>
                    </tr>
                  ) : (
                    (section.rows ?? []).map((row, i) => (
                      <tr key={i}>
                        {row.map((cell, j) => (
                          <td key={j} className={`px-3 py-1.5 text-gray-800 ${isFigure(cell) ? "text-right tabular-nums" : ""}`}>{cell}</td>
                        ))}
                      </tr>
                    ))
                  )}
                  {section.totals && (
                    <tr className="border-t-2 border-[#2D6A4F] font-semibold text-[#1B4332]">
                      {section.totals.map((cell, j) => (
                        <td key={j} className={`px-3 py-2 ${isFigure(cell) ? "text-right tabular-nums" : ""}`}>{cell}</td>
                      ))}
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ))}

      {/* Every sentence, after the figures — as in the PDF. */}
      {notes.length > 0 && (
        <section>
          <h3 className="border-b border-[#2D6A4F] pb-1.5 text-lg font-semibold text-[#1B4332]">Notes</h3>
          <div className="mt-3 space-y-2">
            {notes.map((p, i) => (
              <p key={i} className="leading-relaxed text-gray-800">{p}</p>
            ))}
          </div>
        </section>
      )}

      <p className="border-t border-gray-100 pt-3 text-xs text-gray-500">
        Generated on {dateTime(document?.issuedAt ?? content.generatedAt)}
        {(document?.issuedBy ?? content.preparedBy) && ` by ${document?.issuedBy ?? content.preparedBy}`}
        {(document?.issuedByRole ?? content.preparedByRole) && `, ${document?.issuedByRole ?? content.preparedByRole}`}.
        {document && <span className="text-gray-400"> Ref. {document.reference} · Verification code {document.verificationCode}</span>}
      </p>
    </article>
  );
}
