import { query } from "../config/db";

/**
 * ─────────────────────────────────────────────────────────────────────────────
 * CERTIFICATE OF MEMBERSHIP IN GOOD STANDING
 * ─────────────────────────────────────────────────────────────────────────────
 *
 * A serving member often needs to prove that they belong to their cooperative:
 * a bank asks before a loan, an employer or an embassy asks for proof of
 * occupation. Until now the only certificate the system issued was the one a
 * member receives on LEAVING.
 *
 * A member may now ask for one while still a member. Their cooperative's
 * manager endorses it, then it climbs the same sector -> district -> RCA chain
 * as every other request, and the RCA's final
 * approval issues the certificate, carrying the RCA's mark.
 *
 * "Good standing" has to rest on something an officer can check, not on the
 * member's say-so. So at filing the system reads the member's own record and
 * sets out the facts below. Every officer in the chain judges the same
 * figures, frozen at filing. The checks inform the decision; they do not take
 * it — an officer may approve a member who missed payments for a good reason,
 * or refuse one whose record looks clean.
 *
 * These thresholds are CONFIGURATION, not regulation: working values a
 * deployment may change.
 */

/** Months of membership before standing can be judged at all. */
export const MIN_MEMBERSHIP_MONTHS = 6;
/** Share of the months in which the cooperative recorded contributions that the member paid in. */
export const MIN_CONTRIBUTION_SHARE = 0.75;
/** Share of the activities they were invited to that they attended. */
export const MIN_ATTENDANCE_SHARE = 0.5;
/** The record is read over this many months back. */
export const LOOKBACK_MONTHS = 12;

/** Why members ask for it. The certificate states the purpose it was issued for. */
export const STANDING_PURPOSES = [
  { id: "bank_loan", label: "Loan or bank account" },
  { id: "employment", label: "Employment" },
  { id: "travel_visa", label: "Travel or visa" },
  { id: "another_cooperative", label: "Another cooperative or association" },
  { id: "government_programme", label: "Government programme or support" },
  { id: "other", label: "Other" },
] as const;

export type StandingCheck = {
  id: string;
  label: string;
  ok: boolean;
  detail: string;
};

export interface Standing {
  memberId: string;
  memberName: string;
  membershipNumber: string | null;
  nationalId: string | null;
  status: string;
  joinedOn: string | null;
  monthsOfMembership: number | null;
  rolesHeld: string | null;
  lookback: { from: string; to: string };
  contributions: { monthsPaid: number; monthsRecorded: number; share: number | null; total: number };
  attendance: { attended: number; invited: number; share: number | null };
  overdueLoans: { count: number; balance: number };
  checks: StandingCheck[];
  meetsAll: boolean;
  assessedAt: string;
}

const rwf = (v: number) => `RWF ${Math.round(v).toLocaleString("en-US")}`;
const pct = (v: number) => `${Math.round(v * 100)}%`;

/** The member's record as it stands today, with the checks an officer needs. */
export async function assessStanding(memberId: string): Promise<Standing | null> {
  const m = (
    await query(
      `SELECT m.id, m.full_name, m.membership_number, m.national_id, m.status, m.role,
              TO_CHAR(m.membership_date, 'YYYY-MM-DD') AS joined_on, m.cooperative_id, m.deleted_at
         FROM members m WHERE m.id = $1`,
      [memberId]
    )
  ).rows[0];
  if (!m) return null;

  const to = new Date();
  const from = new Date(to);
  from.setMonth(from.getMonth() - LOOKBACK_MONTHS);
  const fromIso = from.toISOString().slice(0, 10);
  const toIso = to.toISOString().slice(0, 10);

  const [contrib, recorded, total, attend, loans, offices] = await Promise.all([
    // Months in which this member paid in.
    query(
      `SELECT COUNT(DISTINCT DATE_TRUNC('month', date)) AS n FROM member_contributions
        WHERE member_id = $1 AND date BETWEEN $2 AND $3`,
      [memberId, fromIso, toIso]
    ),
    // Months in which the cooperative recorded anybody paying in, since they
    // joined. A month with no records at all says nothing about this member.
    query(
      `SELECT COUNT(DISTINCT DATE_TRUNC('month', mc.date)) AS n
         FROM member_contributions mc JOIN members x ON x.id = mc.member_id
        WHERE x.cooperative_id = $1 AND mc.date BETWEEN GREATEST($2::date, COALESCE($4::date, $2::date)) AND $3`,
      [m.cooperative_id, fromIso, toIso, m.joined_on]
    ),
    query(`SELECT COALESCE(SUM(amount), 0) AS total FROM member_contributions WHERE member_id = $1`, [memberId]),
    query(
      `SELECT COUNT(*) AS invited, COUNT(*) FILTER (WHERE ap.attended) AS attended
         FROM activity_participants ap JOIN activities a ON a.id = ap.activity_id
        WHERE ap.member_id = $1 AND a.deleted_at IS NULL AND a.status = 'completed'
          AND a.date BETWEEN $2 AND $3`,
      [memberId, fromIso, toIso]
    ),
    query(
      `SELECT COUNT(*) AS n, COALESCE(SUM(balance), 0) AS balance FROM loan_records
        WHERE member_id = $1 AND closed_at IS NULL AND balance > 0 AND due_at < CURRENT_DATE`,
      [memberId]
    ),
    query(
      `SELECT role FROM cooperative_leadership WHERE cooperative_id = $1 AND LOWER(name) = LOWER($2)
          AND (end_date IS NULL OR end_date >= CURRENT_DATE)`,
      [m.cooperative_id, m.full_name]
    ),
  ]);

  const monthsOfMembership = m.joined_on
    ? Math.max(0, Math.round((to.getTime() - new Date(m.joined_on).getTime()) / (1000 * 60 * 60 * 24 * 30.44)))
    : null;
  const monthsPaid = Number(contrib.rows[0].n);
  const monthsRecorded = Number(recorded.rows[0].n);
  const contributionShare = monthsRecorded ? Math.min(monthsPaid / monthsRecorded, 1) : null;
  const invited = Number(attend.rows[0].invited);
  const attended = Number(attend.rows[0].attended);
  const attendanceShare = invited ? attended / invited : null;
  const overdueCount = Number(loans.rows[0].n);
  const overdueBalance = Number(loans.rows[0].balance);

  const registerRole = m.role && m.role !== "member" ? m.role.charAt(0).toUpperCase() + m.role.slice(1) : null;
  // The leadership register names the office properly; the member register's
  // role is only a fallback. Using both printed "President, Chairperson" for
  // one office.
  const leadership = [...new Set(offices.rows.map((r: { role: string }) => r.role))];
  const rolesHeld = (leadership.length ? leadership.join(", ") : registerRole) || null;

  const checks: StandingCheck[] = [
    {
      id: "active",
      label: "On the register as an active member",
      ok: m.status === "active" && !m.deleted_at,
      detail: m.deleted_at ? "No longer on the register." : `Register status: ${m.status}.`,
    },
    {
      id: "tenure",
      label: `A member for at least ${MIN_MEMBERSHIP_MONTHS} months`,
      ok: monthsOfMembership != null && monthsOfMembership >= MIN_MEMBERSHIP_MONTHS,
      detail: monthsOfMembership == null ? "No membership date on the register." : `${monthsOfMembership} months.`,
    },
    {
      id: "contributions",
      label: `Paid in at least ${pct(MIN_CONTRIBUTION_SHARE)} of months`,
      ok: contributionShare == null ? true : contributionShare >= MIN_CONTRIBUTION_SHARE,
      detail:
        contributionShare == null
          ? `The cooperative recorded no contributions in the last ${LOOKBACK_MONTHS} months, so this cannot be judged.`
          : `Paid in ${monthsPaid} of the ${monthsRecorded} months the cooperative recorded contributions (${pct(contributionShare)}).`,
    },
    {
      id: "attendance",
      label: `Attended at least ${pct(MIN_ATTENDANCE_SHARE)} of activities invited to`,
      ok: attendanceShare == null ? true : attendanceShare >= MIN_ATTENDANCE_SHARE,
      detail:
        attendanceShare == null
          ? `Not invited to any completed activity in the last ${LOOKBACK_MONTHS} months.`
          : `Attended ${attended} of ${invited} (${pct(attendanceShare)}).`,
    },
    {
      id: "loans",
      label: "No overdue loan",
      ok: overdueCount === 0,
      detail: overdueCount ? `${overdueCount} overdue, ${rwf(overdueBalance)} outstanding.` : "None overdue.",
    },
  ];

  return {
    memberId: m.id,
    memberName: m.full_name,
    membershipNumber: m.membership_number,
    nationalId: m.national_id,
    status: m.status,
    joinedOn: m.joined_on,
    monthsOfMembership,
    rolesHeld,
    lookback: { from: fromIso, to: toIso },
    contributions: { monthsPaid, monthsRecorded, share: contributionShare, total: Number(total.rows[0].total) },
    attendance: { attended, invited, share: attendanceShare },
    overdueLoans: { count: overdueCount, balance: overdueBalance },
    checks,
    meetsAll: checks.every((c) => c.ok),
    assessedAt: new Date().toISOString(),
  };
}

/** "3 years and 4 months", "8 months". */
export function durationWords(months: number | null): string | null {
  if (months == null) return null;
  const years = Math.floor(months / 12);
  const rest = months % 12;
  const y = years ? `${years} year${years === 1 ? "" : "s"}` : "";
  const mo = rest ? `${rest} month${rest === 1 ? "" : "s"}` : "";
  return [y, mo].filter(Boolean).join(" and ") || "less than a month";
}

/** The paragraph printed on the certificate. */
export function goodStandingStatement(input: {
  memberName: string;
  cooperativeName: string;
  registrationNumber: string | null;
  joinedOn: string | null;
  monthsOfMembership: number | null;
  rolesHeld: string | null;
  purposeLabel: string | null;
  asOf: string;
}): string {
  const day = (v: string) => new Date(v).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  const parts = [
    `This is to certify that ${input.memberName} is a registered member of ${input.cooperativeName}` +
      (input.registrationNumber ? ` (registration number ${input.registrationNumber})` : "") +
      ".",
  ];
  const duration = durationWords(input.monthsOfMembership);
  if (input.joinedOn) {
    parts.push(
      `They have been a member since ${day(input.joinedOn)}${duration ? `, a period of ${duration} as at ${day(input.asOf)}` : ""}.`
    );
  }
  if (input.rolesHeld) parts.push(`They hold the office of ${input.rolesHeld}.`);
  parts.push(
    "Having reviewed the cooperative's records, the cooperative, the sector and district cooperative officers " +
      "and the Rwanda Cooperative Agency confirm that they are a good and faithful member, in good standing with the cooperative."
  );
  if (input.purposeLabel) {
    const lead = input.purposeLabel.charAt(0).toLowerCase() + input.purposeLabel.slice(1);
    parts.push(`It is issued at the member's request, for: ${lead}.`);
  }
  return parts.join(" ");
}

export function standingPurposeLabel(id: string | null | undefined): string | null {
  return STANDING_PURPOSES.find((p) => p.id === id)?.label ?? null;
}

/**
 * Issues the certificate once the RCA approves. The record is read AGAIN here
 * rather than copied from the filing: the certificate states the length of
 * membership as at the day it is issued, and a member who left while the
 * request was travelling must not receive one.
 */
export async function issueGoodStandingCertificate(
  request: {
    id: string;
    member_id: string;
    cooperative_id: string;
    submitted_by: string;
    standing: { purposeId?: string; purposeDetail?: string } | null;
  },
  issuer: { id: string; name: string }
): Promise<{ id: string; certificateNumber: string; verificationCode: string } | { refused: string }> {
  const standing = await assessStanding(request.member_id);
  if (!standing) return { refused: "The member's record could not be found." };
  if (!standing.checks.find((c) => c.id === "active")?.ok) {
    return {
      refused:
        `${standing.memberName} is no longer an active member, so a certificate of good standing ` +
        "cannot be issued. Reject the request instead.",
    };
  }

  const coop = (
    await query(`SELECT name, registration_number FROM cooperatives WHERE id = $1`, [request.cooperative_id])
  ).rows[0];
  if (!coop) return { refused: "The cooperative could not be found." };

  const label = standingPurposeLabel(request.standing?.purposeId);
  const detail = request.standing?.purposeDetail || null;
  const purposeLabel =
    request.standing?.purposeId === "other" ? detail || "Other" : detail ? `${label} (${detail})` : label;

  const year = new Date().getFullYear();
  const seq = await query(
    `SELECT COUNT(*) AS n FROM membership_certificates
      WHERE purpose = 'good_standing' AND EXTRACT(YEAR FROM issued_at) = $1`,
    [year]
  );
  const certificateNumber = `GS/${year}/${String(parseInt(seq.rows[0].n, 10) + 1).padStart(5, "0")}`;
  const verificationCode = `${request.id.replace(/-/g, "").slice(0, 8)}${Date.now()
    .toString(36)
    .slice(-6)}`.toUpperCase();

  const statement = goodStandingStatement({
    memberName: standing.memberName,
    cooperativeName: coop.name,
    registrationNumber: coop.registration_number,
    joinedOn: standing.joinedOn,
    monthsOfMembership: standing.monthsOfMembership,
    rolesHeld: standing.rolesHeld,
    purposeLabel,
    asOf: new Date().toISOString(),
  });

  const inserted = await query(
    `INSERT INTO membership_certificates
       (certificate_number, cooperative_id, member_id, issued_to_user_id, purpose, request_id,
        member_name, national_id, membership_number, cooperative_name, registration_number,
        joined_on, left_on, months_of_membership, roles_held, total_contributions,
        statement, verification_code, issued_by, issued_by_name)
     VALUES ($1,$2,$3,$4,'good_standing',$5,$6,$7,$8,$9,$10,$11,NULL,$12,$13,$14,$15,$16,$17,$18)
     RETURNING id`,
    [
      certificateNumber,
      request.cooperative_id,
      request.member_id,
      request.submitted_by,
      request.id,
      standing.memberName,
      standing.nationalId,
      standing.membershipNumber,
      coop.name,
      coop.registration_number,
      standing.joinedOn,
      standing.monthsOfMembership,
      standing.rolesHeld,
      standing.contributions.total,
      statement,
      verificationCode,
      issuer.id,
      `${issuer.name}, Rwanda Cooperative Agency`,
    ]
  );
  const id = inserted.rows[0].id as string;
  await query(`UPDATE cooperative_requests SET certificate_id = $2, updated_at = NOW() WHERE id = $1`, [
    request.id,
    id,
  ]);
  return { id, certificateNumber, verificationCode };
}
