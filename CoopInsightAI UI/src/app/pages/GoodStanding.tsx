import { useEffect, useState } from "react";
import { useAuth } from "../contexts/AuthContext";
import { api } from "../services/api";
import { downloadFromApi } from "../services/pdf";
import { Card } from "../components/Card";
import { Button } from "../components/Button";
import { Input } from "../components/Input";
import { Select } from "../components/Select";
import {
  Award,
  CheckCircle2,
  Clock,
  Download,
  Inbox,
  Undo2,
  XCircle,
} from "lucide-react";

/**
 * ─────────────────────────────────────────────────────────────────────────────
 * CERTIFICATE OF MEMBERSHIP IN GOOD STANDING
 * ─────────────────────────────────────────────────────────────────────────────
 *
 * A serving member asks for proof that they belong to their cooperative, for
 * how long, and that they are a member in good standing — for a bank, an
 * employer, an embassy. They do not have to be leaving.
 *
 * The member's cooperative manager endorses it first; it then climbs
 * sector → district → RCA like every other request. The RCA's
 * approval generates the certificate, with the RCA's mark on it.
 *
 * The officers are shown the member's record as the system read it at filing
 * (tenure, contributions, attendance, loans) so they judge facts, not a claim.
 * The member sees the same figures before filing.
 */

interface StandingCheck {
  id: string;
  label: string;
  ok: boolean;
  detail: string;
}

interface Standing {
  memberName: string;
  membershipNumber: string | null;
  joinedOn: string | null;
  monthsOfMembership: number | null;
  rolesHeld: string | null;
  checks: StandingCheck[];
  meetsAll: boolean;
  assessedAt: string;
  purposeId?: string;
}

interface ProcessStage {
  key: string;
  order: number;
  title: string;
  state: string;
  detail?: string;
}

interface StandingRequest {
  id: string;
  reference: string;
  cooperative_name: string | null;
  sector: string;
  contact_name: string;
  purpose: string | null;
  standing: Standing | null;
  certificate_id: string | null;
  status: string;
  submitted_by: string;
  created_at: string;
  response_due_at: string;
  reviews: Array<{ stage: string; decision: string; note: string | null; reviewerName: string; reviewedAt: string }>;
  process?: { stages: ProcessStage[] };
}

interface Certificate {
  id: string;
  certificate_number: string;
  verification_code: string;
  purpose: string;
  cooperative_name: string;
  issued_at: string;
  statement: string;
}

const STATUS: Record<string, { label: string; chip: string; Icon: typeof Clock }> = {
  pending_cooperative: { label: "With the cooperative manager", chip: "bg-amber-100 text-amber-800", Icon: Clock },
  pending_sector: { label: "With the sector officer", chip: "bg-amber-100 text-amber-800", Icon: Clock },
  pending_district: { label: "With the district officer", chip: "bg-amber-100 text-amber-800", Icon: Clock },
  pending_rca: { label: "With the RCA", chip: "bg-amber-100 text-amber-800", Icon: Clock },
  approved: { label: "Certificate issued", chip: "bg-green-100 text-green-800", Icon: CheckCircle2 },
  rejected: { label: "Refused", chip: "bg-red-100 text-red-700", Icon: XCircle },
  withdrawn: { label: "Withdrawn", chip: "bg-gray-100 text-gray-700", Icon: XCircle },
};

const formatDate = (v: string | null) =>
  v ? new Date(v).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "—";

const duration = (months: number | null) => {
  if (months == null) return "—";
  const y = Math.floor(months / 12);
  const m = months % 12;
  return [y && `${y} year${y === 1 ? "" : "s"}`, m && `${m} month${m === 1 ? "" : "s"}`].filter(Boolean).join(" ") || "under a month";
};

const download = (c: { id: string; certificate_number: string }) =>
  downloadFromApi(
    `/membership/certificates/${c.id}/pdf`,
    `good-standing-${c.certificate_number.replace(/\//g, "-")}.pdf`
  ).catch((err: any) => alert(err?.message ?? "The certificate could not be downloaded."));

function StandingChecks({ standing, title }: { standing: Standing; title: string }) {
  return (
    <div className="rounded-xl border border-gray-200 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs uppercase tracking-wide text-gray-500">{title}</p>
        <span
          className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
            standing.meetsAll ? "bg-green-100 text-green-800" : "bg-amber-100 text-amber-800"
          }`}
        >
          {standing.meetsAll
            ? "Meets every check"
            : `${standing.checks.filter((c) => !c.ok).length} check(s) not met`}
        </span>
      </div>
      <ul className="mt-3 space-y-1.5">
        {standing.checks.map((c) => (
          <li key={c.id} className="flex items-start gap-2 text-sm">
            {c.ok ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#2D6A4F]" />
            ) : (
              <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            )}
            <span>
              <span className="font-medium text-gray-900">{c.label}</span>
              <span className="text-gray-600"> — {c.detail}</span>
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-gray-500">
        Read from the cooperative's records on {formatDate(standing.assessedAt)}. Officers decide; a
        check not met does not refuse the request by itself.
      </p>
    </div>
  );
}

function RequestCard({
  r,
  actions,
  onWithdraw,
}: {
  r: StandingRequest;
  actions?: React.ReactNode;
  onWithdraw?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const status = STATUS[r.status] ?? STATUS.pending_sector;
  const { Icon } = status;
  const pending = r.status.startsWith("pending");

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs text-gray-500">{r.reference}</span>
            <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${status.chip}`}>
              <Icon className="h-3 w-3" />
              {status.label}
            </span>
          </div>
          <p className="mt-1 font-semibold text-gray-900">
            {r.contact_name} · {r.cooperative_name ?? "—"}
          </p>
          <p className="text-sm text-gray-500">
            For: {r.purpose ?? "—"} · requested {formatDate(r.created_at)}
          </p>
        </div>
        <div className="flex flex-col items-end gap-1">
          {r.status === "approved" && r.certificate_id && (
            <Button size="sm" onClick={() => download({ id: r.certificate_id!, certificate_number: r.reference })}>
              <span className="flex items-center gap-2">
                <Download className="h-4 w-4" />
                Certificate PDF
              </span>
            </Button>
          )}
          <button onClick={() => setOpen(!open)} className="text-sm font-medium text-[#2D6A4F] hover:underline">
            {open ? "Hide" : "View"}
          </button>
        </div>
      </div>

      {open && (
        <div className="mt-4 space-y-4 border-t border-gray-200 pt-4">
          {r.standing && <StandingChecks standing={r.standing} title="The member's record at filing" />}

          {r.process?.stages && (
            <ol className="space-y-2">
              {r.process.stages.map((st) => (
                <li key={st.key} className="flex items-start gap-2 text-sm">
                  <span
                    className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[10px] font-semibold ${
                      st.state === "done"
                        ? "border-green-600 bg-green-600 text-white"
                        : st.state === "current"
                          ? "border-[#2D6A4F] text-[#2D6A4F]"
                          : st.state === "failed"
                            ? "border-red-500 bg-red-500 text-white"
                            : "border-gray-300 text-gray-400"
                    }`}
                  >
                    {st.state === "done" ? "✓" : st.order}
                  </span>
                  <span className={st.state === "pending" ? "text-gray-500" : "text-gray-900"}>
                    {st.title}
                    {st.detail && <span className="block text-xs text-gray-500">{st.detail}</span>}
                  </span>
                </li>
              ))}
            </ol>
          )}

          {r.reviews?.length > 0 && (
            <ul className="space-y-2">
              {r.reviews.map((v, i) => (
                <li key={i} className="rounded-lg bg-gray-50 px-3 py-2 text-sm">
                  <span className="font-medium text-gray-900">{v.reviewerName}</span>{" "}
                  <span className="text-gray-500">
                    ({v.stage}) — {v.decision} on {formatDate(v.reviewedAt)}
                  </span>
                  {v.note && <p className="mt-1 text-gray-700">{v.note}</p>}
                </li>
              ))}
            </ul>
          )}

          {pending && onWithdraw && (
            <Button size="sm" variant="outline" onClick={onWithdraw}>
              <span className="flex items-center gap-2">
                <Undo2 className="h-4 w-4" />
                Withdraw this request
              </span>
            </Button>
          )}

          {actions}
        </div>
      )}
    </Card>
  );
}

export function GoodStandingPanel() {
  const { user } = useAuth();
  const isOversight = ["admin", "generalManager", "government"].includes(user?.role ?? "");
  const isManager = ["manager", "cooperative"].includes(user?.role ?? "");
  const isAdmin = ["admin", "generalManager"].includes(user?.role ?? "");
  // Who may decide a request at the step it has reached.
  const canDecide = (r: StandingRequest) =>
    r.status.startsWith("pending") &&
    r.submitted_by !== user?.id &&
    (isAdmin ||
      (r.status === "pending_cooperative" ? isManager : isOversight));

  const [purposes, setPurposes] = useState<Array<{ id: string; label: string }>>([]);
  const [preview, setPreview] = useState<Standing | null>(null);
  const [previewNote, setPreviewNote] = useState("");
  const [requests, setRequests] = useState<StandingRequest[]>([]);
  const [certificates, setCertificates] = useState<Certificate[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [form, setForm] = useState({ purposeId: "", purposeDetail: "", contactPhone: user?.phone ?? "" });

  const load = async () => {
    setLoading(true);
    try {
      const [criteria, list] = await Promise.all([
        api.get<{ data: { goodStanding: { purposes: Array<{ id: string; label: string }> } } }>(
          "/cooperative-requests/criteria"
        ),
        api.get<{ data: StandingRequest[] }>("/cooperative-requests?type=good_standing"),
      ]);
      setPurposes(criteria.data?.goodStanding?.purposes ?? []);
      setRequests(Array.isArray(list.data) ? list.data : []);
      if (!isOversight) {
        const [p, certs] = await Promise.all([
          api.get<{ data: Standing | null; message?: string }>("/cooperative-requests/good-standing/preview"),
          api.get<{ data: Certificate[] }>("/membership/certificates"),
        ]);
        setPreview(p.data);
        setPreviewNote(p.message ?? "");
        setCertificates((certs.data ?? []).filter((c) => c.purpose === "good_standing"));
      }
    } catch (err: any) {
      setError(err?.message ?? "Could not load certificate requests.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const submit = async () => {
    setError("");
    setMessage("");
    if (!form.purposeId) return setError("Say what the certificate is for.");
    if (form.purposeId === "other" && form.purposeDetail.trim().length < 5) {
      return setError("Describe what the certificate is for.");
    }
    setBusy(true);
    try {
      const res = await api.post<{ message: string }>("/cooperative-requests/good-standing", {
        purposeId: form.purposeId,
        purposeDetail: form.purposeDetail.trim() || undefined,
        contactPhone: form.contactPhone || undefined,
      });
      setMessage(res.message);
      setShowForm(false);
      setForm({ purposeId: "", purposeDetail: "", contactPhone: user?.phone ?? "" });
      await load();
    } catch (err: any) {
      setError(err?.message ?? "Could not send the request.");
    } finally {
      setBusy(false);
    }
  };

  const withdraw = async (id: string) => {
    setError("");
    try {
      const res = await api.patch<{ message: string }>(`/cooperative-requests/${id}/withdraw`, {});
      setMessage(res.message);
      await load();
    } catch (err: any) {
      setError(err?.message ?? "Could not withdraw the request.");
    }
  };

  const decide = async (id: string, decision: "approved" | "rejected" | "returned") => {
    setError("");
    setMessage("");
    if (decision !== "approved" && !notes[id]?.trim()) {
      return setError("Give a reason before refusing or returning — the member is told.");
    }
    setBusy(true);
    try {
      const res = await api.patch<{ message: string }>(`/cooperative-requests/${id}/decision`, {
        decision,
        note: notes[id]?.trim() || undefined,
      });
      setMessage(res.message);
      setNotes({ ...notes, [id]: "" });
      await load();
    } catch (err: any) {
      setError(err?.message ?? "Could not record the decision.");
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <p className="text-gray-500">Loading certificate requests…</p>;

  const mine = requests.filter((r) => r.submitted_by === user?.id);
  const toReview = requests.filter((r) => r.submitted_by !== user?.id);
  const openRequest = mine.find((r) => r.status.startsWith("pending"));

  return (
    <div className="space-y-6">
      {message && (
        <div className="rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800">{message}</div>
      )}
      {error && <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}

      {!isOversight && (
        <Card className="p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex max-w-2xl items-start gap-3">
              <Award className="mt-0.5 h-5 w-5 text-[#2D6A4F]" />
              <div>
                <h3 className="text-lg font-semibold text-gray-900">Certificate of membership in good standing</h3>
                <p className="mt-1 text-sm text-gray-600">
                  Proof that you belong to your cooperative, since when, and that you are a member in good
                  standing, for a bank, an employer or an embassy. You stay a member. Your cooperative's manager
                  endorses the request, then it goes to the sector officer, the district and the RCA. The
                  certificate is issued with the RCA's mark and a QR code anyone can scan to check it.
                </p>
              </div>
            </div>
            {preview && !openRequest && !showForm && (
              <Button onClick={() => { setShowForm(true); setMessage(""); setError(""); }}>
                <span className="flex items-center gap-2">
                  <Award className="h-4 w-4" />
                  Request a certificate
                </span>
              </Button>
            )}
          </div>

          {!preview && (
            <p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-800">
              {previewNote || "Your account is not linked to a member on the register."} Ask your cooperative's
              manager to link it.
            </p>
          )}

          {preview && (
            <div className="mt-5 space-y-4">
              <dl className="grid gap-3 text-sm sm:grid-cols-3">
                <div>
                  <dt className="text-xs text-gray-500">Member</dt>
                  <dd className="font-medium text-gray-900">{preview.memberName}</dd>
                </div>
                <div>
                  <dt className="text-xs text-gray-500">Member since</dt>
                  <dd className="font-medium text-gray-900">{formatDate(preview.joinedOn)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-gray-500">Length of membership</dt>
                  <dd className="font-medium text-gray-900">{duration(preview.monthsOfMembership)}</dd>
                </div>
              </dl>
              <StandingChecks standing={preview} title="What the officers will see" />
            </div>
          )}

          {showForm && (
            <div className="mt-6 space-y-5 border-t border-gray-200 pt-5">
              <Select
                label="What is the certificate for? *"
                value={form.purposeId}
                onChange={(e) => setForm({ ...form, purposeId: e.target.value })}
                options={[{ value: "", label: "Select…" }, ...purposes.map((p) => ({ value: p.id, label: p.label }))]}
              />
              <div className="grid gap-5 sm:grid-cols-2">
                <Input
                  label={form.purposeId === "other" ? "Describe it *" : "Details (optional)"}
                  value={form.purposeDetail}
                  onChange={(e) => setForm({ ...form, purposeDetail: e.target.value })}
                  placeholder="e.g. Loan application at Bank of Kigali"
                />
                <Input
                  label="Phone to reach you on"
                  type="tel"
                  value={form.contactPhone}
                  onChange={(e) => setForm({ ...form, contactPhone: e.target.value })}
                  placeholder="+250 7xx xxx xxx"
                />
              </div>
              <p className="text-xs text-gray-500">The purpose is printed on the certificate.</p>
              <div className="flex flex-wrap gap-3">
                <Button disabled={busy} onClick={submit}>
                  {busy ? "Sending…" : "Send request"}
                </Button>
                <Button variant="outline" onClick={() => { setShowForm(false); setError(""); }}>
                  Cancel
                </Button>
              </div>
            </div>
          )}
        </Card>
      )}

      {!isOversight && certificates.length > 0 && (
        <div className="space-y-3">
          <h3 className="text-lg font-semibold text-gray-900">Your certificates of good standing</h3>
          {certificates.map((c) => (
            <Card key={c.id} className="p-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0 max-w-3xl">
                  <p className="font-mono text-sm font-semibold text-gray-900">{c.certificate_number}</p>
                  <p className="text-xs text-gray-500">
                    {c.cooperative_name} · issued {formatDate(c.issued_at)} · scan the QR code on the
                    certificate to verify it
                  </p>
                  <p className="mt-2 text-sm text-gray-700">{c.statement}</p>
                </div>
                <Button size="sm" onClick={() => download(c)}>
                  <span className="flex items-center gap-2">
                    <Download className="h-4 w-4" />
                    Download PDF
                  </span>
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      {mine.length > 0 && (
        <div className="space-y-3">
          <h3 className="text-lg font-semibold text-gray-900">Your requests</h3>
          {mine.map((r) => (
            <RequestCard key={r.id} r={r} onWithdraw={() => withdraw(r.id)} />
          ))}
        </div>
      )}

      {(isOversight || isManager) && (
        <div className="space-y-3">
          <h3 className="text-lg font-semibold text-gray-900">
            {isManager ? "Members' certificate requests" : "Certificate requests"}
            {toReview.some(canDecide) && (
              <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">
                {toReview.filter(canDecide).length}
              </span>
            )}
          </h3>
          {toReview.length === 0 ? (
            <Card className="p-10 text-center">
              <Inbox className="mx-auto h-8 w-8 text-gray-400" />
              <p className="mt-3 font-medium text-gray-900">No certificate requests in your scope</p>
              <p className="mt-1 text-sm text-gray-500">
                {isManager
                  ? "When one of your members asks for a certificate of good standing, you endorse it here first."
                  : "Members asking for a certificate of good standing appear here when the request reaches you."}
              </p>
            </Card>
          ) : (
            toReview.map((r) => (
              <RequestCard
                key={r.id}
                r={r}
                actions={
                  canDecide(r) ? (
                    <div className="border-t border-gray-200 pt-4">
                      <label className="mb-1 block text-sm font-medium text-gray-700">
                        Your note (required to refuse or return)
                      </label>
                      <textarea
                        rows={2}
                        value={notes[r.id] ?? ""}
                        onChange={(e) => setNotes({ ...notes, [r.id]: e.target.value })}
                        placeholder="What you checked. The member is told."
                        className="w-full rounded-lg border border-gray-300 px-4 py-2 focus:outline-none focus:ring-2 focus:ring-[#2D6A4F]"
                      />
                      <div className="mt-3 flex flex-wrap gap-3">
                        <Button size="sm" disabled={busy} onClick={() => decide(r.id, "approved")}>
                          {r.status === "pending_rca"
                            ? "Approve & issue certificate"
                            : r.status === "pending_cooperative"
                              ? "Endorse & send to the sector"
                              : "Approve & forward"}
                        </Button>
                        <Button size="sm" variant="outline" disabled={busy} onClick={() => decide(r.id, "returned")}>
                          Return for more information
                        </Button>
                        <Button size="sm" variant="danger" disabled={busy} onClick={() => decide(r.id, "rejected")}>
                          Refuse
                        </Button>
                      </div>
                    </div>
                  ) : null
                }
              />
            ))
          )}
        </div>
      )}
    </div>
  );
}
