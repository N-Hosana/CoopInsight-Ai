import PDFDocument from "pdfkit";
import QRCode from "qrcode";
import path from "path";
import { durationWords } from "./goodStanding";

/**
 * ─────────────────────────────────────────────────────────────────────────────
 * THE CERTIFICATE OF MEMBERSHIP IN GOOD STANDING, AS A CERTIFICATE
 * ─────────────────────────────────────────────────────────────────────────────
 *
 * Reports use the plain document layout in pdf.ts. A certificate a member hands
 * to a bank should look like a certificate: landscape, bordered, the name in
 * script, a seal, two signature lines, and a QR code that opens the public
 * verification page, so whoever is shown it can check it with a phone.
 *
 * Fonts are bundled under assets/fonts (SIL Open Font License), so the output
 * is the same on any server.
 */

const ASSETS = path.join(__dirname, "../../assets");
const RCA_LOGO = path.join(ASSETS, "rca-logo.png");
const SCRIPT_FONT = path.join(ASSETS, "fonts/GreatVibes-Regular.ttf");
const TITLE_FONT = path.join(ASSETS, "fonts/ZillaSlab-Bold.ttf");

const NAVY = "#14305C";
const BLUE = "#3A6FC4";
const LIGHT = "#6E9BE0";
const INK = "#1F2937";
const MUTED = "#5B6472";

export interface GoodStandingCertificateData {
  certificateNumber: string;
  verificationCode: string;
  memberName: string;
  membershipNumber: string | null;
  nationalId: string | null;
  cooperativeName: string;
  registrationNumber: string | null;
  joinedOn: string | null;
  monthsOfMembership: number | null;
  rolesHeld: string | null;
  purpose: string | null;
  issuedAt: string;
  issuedByName: string | null;
  revokedAt: string | null;
}

const day = (v: string | null) =>
  v ? new Date(v).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) : null;

/**
 * Registers often write the surname in capitals ("UWIHOREYE Josephine"), which
 * is unreadable in a script face. Words written wholly in capitals are shown
 * in title case; anything else is left as recorded.
 */
function displayName(name: string): string {
  return name
    .split(/\s+/)
    .map((w) => (w.length > 1 && w === w.toUpperCase() ? w.charAt(0) + w.slice(1).toLowerCase() : w))
    .join(" ");
}

/** Where the QR code points: the public verification page of the portal. */
export function verificationUrl(code: string): string {
  const base = (process.env.CLIENT_URL || "http://localhost:5173").replace(/\/+$/, "");
  return `${base}/verify/${encodeURIComponent(code)}`;
}

export async function renderGoodStandingCertificate(c: GoodStandingCertificateData): Promise<Buffer> {
  const qr = await QRCode.toBuffer(verificationUrl(c.verificationCode), {
    margin: 1,
    width: 320,
    errorCorrectionLevel: "M",
    color: { dark: NAVY, light: "#FFFFFF" },
  });

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: "A4",
      layout: "landscape",
      margin: 0,
      info: {
        Title: `Certificate of Membership in Good Standing — ${c.memberName}`,
        Author: "Rwanda Cooperative Agency",
        Subject: c.certificateNumber,
      },
    });
    const chunks: Buffer[] = [];
    doc.on("data", (b: Buffer) => chunks.push(b));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    doc.registerFont("Script", SCRIPT_FONT);
    doc.registerFont("Title", TITLE_FONT);

    const W = doc.page.width;
    const H = doc.page.height;
    const cx = W / 2;
    const centred = (text: string, y: number, width = W - 160) =>
      doc.text(text, cx - width / 2, y, { width, align: "center", lineBreak: false });

    // ── Frame: double border and the four corner ornaments ──────────────────
    doc.rect(22, 22, W - 44, H - 44).lineWidth(1.4).strokeColor(NAVY).stroke();
    doc.rect(30, 30, W - 60, H - 60).lineWidth(0.5).strokeColor(BLUE).stroke();

    const corner = (flipX: boolean, flipY: boolean) => {
      const X = (x: number) => (flipX ? W - x : x);
      const Y = (y: number) => (flipY ? H - y : y);
      doc.polygon([X(0), Y(0)], [X(140), Y(0)], [X(0), Y(100)]).fillColor(NAVY).fill();
      doc.polygon([X(140), Y(0)], [X(162), Y(0)], [X(0), Y(116)], [X(0), Y(100)]).fillColor(LIGHT).fill();
    };
    corner(false, false);
    corner(true, false);
    corner(false, true);
    corner(true, true);

    // ── The issuing authority ───────────────────────────────────────────────
    try {
      doc.image(RCA_LOGO, cx - 80, 40, { fit: [160, 68], align: "center", valign: "center" });
    } catch {
      // A missing logo must not stop the certificate.
    }

    // ── Title ────────────────────────────────────────────────────────────────
    doc.font("Title").fontSize(50).fillColor(NAVY);
    centred("CERTIFICATE", 112);

    const sub = "OF MEMBERSHIP IN GOOD STANDING";
    doc.font("Helvetica").fontSize(12.5).fillColor(NAVY);
    const subW = doc.widthOfString(sub, { characterSpacing: 2.5 });
    doc.text(sub, cx - subW / 2, 172, { characterSpacing: 2.5, lineBreak: false });
    doc.lineWidth(1.2).strokeColor(NAVY);
    doc.moveTo(cx - subW / 2 - 70, 179).lineTo(cx - subW / 2 - 14, 179).stroke();
    doc.moveTo(cx + subW / 2 + 14, 179).lineTo(cx + subW / 2 + 70, 179).stroke();

    // ── The member ───────────────────────────────────────────────────────────
    doc.font("Helvetica").fontSize(11.5).fillColor(MUTED);
    centred("This is to certify that", 202);

    let nameSize = 40;
    doc.font("Script");
    const name = displayName(c.memberName);
    while (nameSize > 26 && doc.fontSize(nameSize).widthOfString(name) > 500) nameSize -= 1;
    doc.fillColor(BLUE);
    centred(name, 222 + (40 - nameSize) / 2);
    doc.moveTo(cx - 230, 272).lineTo(cx + 230, 272).lineWidth(1).strokeColor(BLUE).stroke();

    // ── What is certified ───────────────────────────────────────────────────
    const since = day(c.joinedOn);
    const span = durationWords(c.monthsOfMembership);
    const body =
      `is a registered member of ${c.cooperativeName}` +
      (c.registrationNumber ? `, registration no. ${c.registrationNumber},` : "") +
      (since ? ` and has been a member since ${since}${span ? `, a period of ${span}` : ""}` : "") +
      ". Having reviewed the cooperative's records, the cooperative, the sector and district " +
      "cooperative officers and the Rwanda Cooperative Agency confirm that they are a good and " +
      "faithful member, in good standing with the cooperative.";
    doc.font("Helvetica").fontSize(10.5).fillColor(INK);
    doc.text(body, cx - 300, 286, { width: 600, align: "center", lineGap: 3 });

    const particulars = [
      c.membershipNumber && `Membership no. ${c.membershipNumber}`,
      c.nationalId && `National ID ${c.nationalId}`,
      c.rolesHeld && `Office held: ${c.rolesHeld}`,
    ].filter(Boolean) as string[];
    let y = doc.y + 8;
    doc.font("Helvetica").fontSize(9).fillColor(MUTED);
    if (particulars.length) {
      centred(particulars.join("   ·   "), y);
      y += 14;
    }
    if (c.purpose) {
      doc.font("Helvetica-Oblique").fontSize(9).fillColor(MUTED);
      centred(`Issued at the member's request for: ${c.purpose}`, y);
    }

    // ── Signatures and seal ─────────────────────────────────────────────────
    const lineY = 488;
    const signature = (x: number, title: string, under: string) => {
      doc.moveTo(x - 95, lineY).lineTo(x + 95, lineY).lineWidth(1).strokeColor(NAVY).stroke();
      doc.font("Helvetica-Bold").fontSize(8.5).fillColor(NAVY)
        .text(title.toUpperCase(), x - 110, lineY + 7, { width: 220, align: "center", lineBreak: false });
      doc.font("Helvetica").fontSize(7.5).fillColor(MUTED)
        .text(under, x - 110, lineY + 20, { width: 220, align: "center", lineBreak: false });
    };
    signature(190, "Cooperative President", "Signature and date");
    signature(600, "For the Rwanda Cooperative Agency", c.issuedByName ?? "Signature and date");

    // The seal: a rosette with the agency's name around the rim.
    const sx = cx;
    const sy = 470;
    const points: Array<[number, number]> = [];
    const tips = 28;
    for (let i = 0; i < tips * 2; i++) {
      const a = (Math.PI * i) / tips - Math.PI / 2;
      const r = i % 2 === 0 ? 46 : 41;
      points.push([sx + r * Math.cos(a), sy + r * Math.sin(a)]);
    }
    doc.polygon(...points).fillColor(NAVY).fill();
    doc.circle(sx, sy, 35).lineWidth(0.8).strokeColor("#FFFFFF").stroke();
    doc.circle(sx, sy, 22).lineWidth(0.6).strokeColor("#FFFFFF").stroke();

    const rim = "RWANDA COOPERATIVE AGENCY  •  GOOD STANDING  •  ";
    doc.font("Helvetica-Bold").fontSize(5.6).fillColor("#FFFFFF");
    // Each letter takes an arc proportional to its width, so the lettering is
    // evenly spaced however narrow an "I" or wide a "W".
    const rimR = 28.5;
    const widths = [...rim].map((ch) => doc.widthOfString(ch));
    const total = widths.reduce((s, w) => s + w, 0);
    let along = 0;
    for (let i = 0; i < rim.length; i++) {
      const ch = rim[i];
      const w = widths[i];
      const a = -Math.PI / 2 + ((along + w / 2) / total) * 2 * Math.PI;
      along += w;
      doc.save();
      doc.translate(sx + rimR * Math.cos(a), sy + rimR * Math.sin(a));
      doc.rotate((a * 180) / Math.PI + 90);
      doc.text(ch, -w / 2, -2.5, { lineBreak: false });
      doc.restore();
    }
    doc.font("Title").fontSize(13).fillColor("#FFFFFF");
    const rca = doc.widthOfString("RCA");
    doc.text("RCA", sx - rca / 2, sy - 7.5, { lineBreak: false });

    // ── QR code: scan to verify ─────────────────────────────────────────────
    const qx = 712;
    const qy = 410;
    const qs = 78;
    doc.image(qr, qx, qy, { width: qs, height: qs });
    doc.font("Helvetica-Bold").fontSize(7).fillColor(NAVY)
      .text("SCAN TO VERIFY", qx - 10, qy + qs + 4, { width: qs + 20, align: "center", lineBreak: false });

    // ── Footer ───────────────────────────────────────────────────────────────
    const issued = day(c.issuedAt);
    doc.font("Helvetica").fontSize(8).fillColor(MUTED);
    centred(`Certificate no. ${c.certificateNumber}   ·   Issued ${issued}`, 540, 460);

    // ── A revoked certificate says so across its face ───────────────────────
    if (c.revokedAt) {
      doc.save();
      doc.rotate(-24, { origin: [cx, H / 2] });
      doc.font("Helvetica-Bold").fontSize(96).fillColor("#B91C1C").fillOpacity(0.18);
      centred("REVOKED", H / 2 - 48, W);
      doc.restore();
      doc.fillOpacity(1);
      doc.font("Helvetica-Bold").fontSize(9).fillColor("#B91C1C");
      centred(`Revoked on ${day(c.revokedAt)}`, 526, 460);
    }

    doc.end();
  });
}
