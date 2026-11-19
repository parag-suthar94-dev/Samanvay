import { prisma } from "@/lib/prisma";
import {
  buildStandaloneDocumentHtmlDataUrl,
  embedRecipientESignatureIntoDataUrl,
  type RecipientProfile,
} from "@/lib/document-studio";
import { resolveLetterheadByIdOrDefault } from "@/lib/letterhead-store";
import {
  getActiveOrganizationContext,
  resolveEmployeeOrganization,
} from "@/lib/organization-store";
import {
  computeMissedEmiPenalty,
  formatINR,
  formatMonthLabel,
} from "@/lib/loan-engine";

function escHtml(text: string | number | null | undefined): string {
  return String(text ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatPenaltyNormText(loan: {
  isInterestFree: boolean;
  monthlyEmiAmount: number;
  penaltyMode?: string | null;
  penaltyPercent?: number | null;
  penaltyFixedAmount?: number | null;
}): string {
  if (loan.isInterestFree) {
    return "Zero-Interest Policy — Any unpaid / deferred month shifts forward automatically with ₹0 interest and ₹0 penalty.";
  }
  const mode = String(loan.penaltyMode || "NONE").toUpperCase();
  const pct = Number(loan.penaltyPercent || 0);
  const fixed = Number(loan.penaltyFixedAmount || 0);
  const preview = computeMissedEmiPenalty({
    isInterestFree: false,
    baseAmount: loan.monthlyEmiAmount,
    penaltyMode: mode,
    penaltyPercent: pct,
    penaltyFixedAmount: fixed,
  });
  if (mode === "PERCENT") {
    return `${pct}% of unpaid EMI per missed month (~${formatINR(preview.percentComponent)}) + monthly interest accrual.`;
  }
  if (mode === "FIXED") {
    return `Fixed ${formatINR(fixed)} per missed month + monthly interest accrual.`;
  }
  if (mode === "LOWER_OF_BOTH") {
    return `Whichever is Lower of ${pct}% of EMI (${formatINR(preview.percentComponent)}) or ${formatINR(fixed)} per missed month -> ${formatINR(preview.penaltyAmount)}/missed EMI + monthly interest accrual.`;
  }
  return "Monthly interest continues on unpaid balance; no additional fixed/% penalty configured.";
}

function buildSanctionHtmlBlocks(params: {
  loan: {
    loanNumber: string;
    kind: string;
    title: string;
    purposeNotes: string | null;
    principalAmount: number;
    isInterestFree: boolean;
    interestRateAnnual: number;
    interestType: string;
    tenureMonths: number;
    monthlyEmiAmount: number;
    totalInterestAmount: number;
    totalPenaltyAmount?: number;
    totalPayableAmount: number;
    requestDate: string;
    disbursementDate: string | null;
    emiStartMonth: string;
    disbursementMode: string | null;
    disbursementRef: string | null;
    approvedByName: string | null;
    proposedByName?: string | null;
    penaltyMode?: string | null;
    penaltyPercent?: number | null;
    penaltyFixedAmount?: number | null;
  };
  employee: {
    empCode: string;
    name: string;
    department: string;
    designation: string;
    employeeType: string;
  };
  installments: Array<{
    installmentNo: number;
    month: string;
    dueDate: string | null;
    openingBalance: number;
    scheduledEmi: number;
    principalComponent: number;
    interestComponent: number;
    penaltyAmount?: number;
    closingBalance: number;
  }>;
  companyName: string;
  primaryColor: string;
  introNote?: string;
}): string[] {
  const { loan, employee, installments, companyName, primaryColor, introNote } =
    params;
  const isAdvance = loan.kind === "SALARY_ADVANCE";
  const facilityLabel = isAdvance ? "Salary Advance" : "Employee Loan";
  const interestText = loan.isInterestFree
    ? "Interest-Free (0% p.a.)"
    : `${loan.interestRateAnnual}% p.a. (${
        loan.interestType === "FLAT" ? "Flat Rate" : "Reducing Balance"
      })`;
  const payoutModeText =
    loan.disbursementMode || "Bank (Via IMPS, RTGS or UPI)";
  const penaltyNormText = formatPenaltyNormText(loan);
  const showPenaltyCol =
    !loan.isInterestFree ||
    installments.some((ins) => Number(ins.penaltyAmount || 0) > 0);

  const blocks: string[] = [];

  blocks.push(`
    <p style="margin:0 0 10px 0;font-size:10.5pt;line-height:1.58;">
      With reference to your formal application dated <strong>${escHtml(
        loan.requestDate
      )}</strong>, <strong>${escHtml(
    companyName
  )}</strong> is pleased to sanction the following <strong>${escHtml(
    facilityLabel
  )}</strong> facility in favour of <strong>${escHtml(
    employee.name
  )}</strong> (${escHtml(employee.empCode)} — ${escHtml(
    employee.designation
  )}, ${escHtml(employee.department)}), proposed by <strong>${escHtml(
    loan.proposedByName || loan.approvedByName || "Management"
  )}</strong> and accepted under the sanctioned repayment terms and norms set out below.
    </p>
  `);

  if (introNote) {
    blocks.push(
      `<p style="margin:0 0 10px 0;font-size:10pt;line-height:1.55;color:#334155;">${escHtml(
        introNote
      )}</p>`
    );
  }

  blocks.push(`
    <div style="margin:12px 0;border:1px solid #cbd5e1;border-radius:8px;overflow:hidden;">
      <div style="background:${escHtml(
        primaryColor
      )};color:#ffffff;padding:7px 12px;font-size:9.5pt;font-weight:700;letter-spacing:0.4px;text-transform:uppercase;">
        ${escHtml(facilityLabel)} Sanction Summary &amp; Proposed Terms
      </div>
      <table style="width:100%;border-collapse:collapse;font-size:9.5pt;">
        <tbody>
          <tr style="border-bottom:1px solid #e2e8f0;">
            <td style="padding:6px 10px;color:#475569;width:26%;background:#f8fafc;font-weight:600;">Facility Reference</td>
            <td style="padding:6px 10px;color:#0f172a;font-weight:700;width:24%;">${escHtml(
              loan.loanNumber
            )}</td>
            <td style="padding:6px 10px;color:#475569;width:26%;background:#f8fafc;font-weight:600;">Request Date</td>
            <td style="padding:6px 10px;color:#0f172a;font-weight:600;">${escHtml(
              loan.requestDate
            )}</td>
          </tr>
          <tr style="border-bottom:1px solid #e2e8f0;">
            <td style="padding:6px 10px;color:#475569;background:#f8fafc;font-weight:600;">Facility Type</td>
            <td style="padding:6px 10px;color:#0f172a;font-weight:600;">${escHtml(
              facilityLabel
            )}</td>
            <td style="padding:6px 10px;color:#475569;background:#f8fafc;font-weight:600;">Loan Title / Purpose</td>
            <td style="padding:6px 10px;color:#0f172a;font-weight:600;">${escHtml(
              loan.title
            )}</td>
          </tr>
          <tr style="border-bottom:1px solid #e2e8f0;">
            <td style="padding:6px 10px;color:#475569;background:#f8fafc;font-weight:600;">Sanctioned Principal</td>
            <td style="padding:6px 10px;color:#0f172a;font-weight:700;">${escHtml(
              formatINR(loan.principalAmount)
            )}</td>
            <td style="padding:6px 10px;color:#475569;background:#f8fafc;font-weight:600;">Interest Rate &amp; Method</td>
            <td style="padding:6px 10px;color:#0f172a;font-weight:600;">${escHtml(
              interestText
            )}</td>
          </tr>
          <tr style="border-bottom:1px solid #e2e8f0;">
            <td style="padding:6px 10px;color:#475569;background:#f8fafc;font-weight:600;">Total Interest</td>
            <td style="padding:6px 10px;color:#0f172a;">${escHtml(
              formatINR(loan.totalInterestAmount)
            )}</td>
            <td style="padding:6px 10px;color:#475569;background:#f8fafc;font-weight:600;">Total Repayable</td>
            <td style="padding:6px 10px;color:#0f172a;font-weight:700;">${escHtml(
              formatINR(loan.totalPayableAmount)
            )}</td>
          </tr>
          <tr style="border-bottom:1px solid #e2e8f0;">
            <td style="padding:6px 10px;color:#475569;background:#f8fafc;font-weight:600;">Monthly EMI</td>
            <td style="padding:6px 10px;color:${escHtml(
              primaryColor
            )};font-weight:700;">${escHtml(
    formatINR(loan.monthlyEmiAmount)
  )} / mo</td>
            <td style="padding:6px 10px;color:#475569;background:#f8fafc;font-weight:600;">EMI Tenure &amp; Start</td>
            <td style="padding:6px 10px;color:#0f172a;font-weight:600;">${
              loan.tenureMonths
            } Installment${loan.tenureMonths === 1 ? "" : "s"} • From ${escHtml(
    formatMonthLabel(loan.emiStartMonth)
  )}</td>
          </tr>
          <tr style="border-bottom:1px solid #e2e8f0;">
            <td style="padding:6px 10px;color:#475569;background:#f8fafc;font-weight:600;">Preferred Payout Mode</td>
            <td style="padding:6px 10px;color:#0f172a;font-weight:600;">${escHtml(
              payoutModeText
            )}</td>
            <td style="padding:6px 10px;color:#475569;background:#f8fafc;font-weight:600;">Disbursement Ref / Date</td>
            <td style="padding:6px 10px;color:#0f172a;">${escHtml(
              loan.disbursementDate
                ? `${loan.disbursementDate}${
                    loan.disbursementRef ? ` (${loan.disbursementRef})` : ""
                  }`
                : "Upon Applicant E-Sign"
            )}</td>
          </tr>
          <tr>
            <td style="padding:6px 10px;color:#475569;background:#f8fafc;font-weight:600;">Missed-EMI / Penalty Rule</td>
            <td colspan="3" style="padding:6px 10px;color:#0f172a;">${escHtml(
              penaltyNormText
            )}</td>
          </tr>
        </tbody>
      </table>
    </div>
  `);

  if (loan.purposeNotes) {
    const formattedRemarks = escHtml(loan.purposeNotes).replace(/\r?\n/g, "<br/>");
    blocks.push(
      `<div style="margin:6px 0 10px 0;padding:8px 10px;border-left:3px solid ${escHtml(
        primaryColor
      )};background:#f8fafc;font-size:9.3pt;color:#334155;line-height:1.5;"><strong>Applicant Remarks &amp; Purpose:</strong><br/>${formattedRemarks}</div>`
    );
  }

  if (installments.length > 0) {
    const rowsHtml = installments
      .map(
        (ins, idx) => `
          <tr style="border-bottom:1px solid #e2e8f0;background:${
            idx % 2 === 1 ? "#f8fafc" : "#ffffff"
          };">
            <td style="padding:5px 8px;text-align:center;font-weight:600;">#${
              ins.installmentNo
            }</td>
            <td style="padding:5px 8px;font-weight:600;">${escHtml(
              formatMonthLabel(ins.month)
            )}</td>
            <td style="padding:5px 8px;">${escHtml(
              ins.dueDate || `${ins.month}-05`
            )}</td>
            <td style="padding:5px 8px;text-align:right;">${escHtml(
              formatINR(ins.openingBalance)
            )}</td>
            <td style="padding:5px 8px;text-align:right;">${escHtml(
              formatINR(ins.principalComponent)
            )}</td>
            <td style="padding:5px 8px;text-align:right;">${escHtml(
              formatINR(ins.interestComponent)
            )}</td>
            ${
              showPenaltyCol
                ? `<td style="padding:5px 8px;text-align:right;">${escHtml(
                    formatINR(ins.penaltyAmount || 0)
                  )}</td>`
                : ""
            }
            <td style="padding:5px 8px;text-align:right;font-weight:700;color:#0f172a;">${escHtml(
              formatINR(ins.scheduledEmi)
            )}</td>
            <td style="padding:5px 8px;text-align:right;">${escHtml(
              formatINR(ins.closingBalance)
            )}</td>
          </tr>
        `
      )
      .join("");

    blocks.push(`
      <div style="margin:12px 0;">
        <div style="font-size:9.5pt;font-weight:700;color:${escHtml(
          primaryColor
        )};margin-bottom:5px;text-transform:uppercase;letter-spacing:0.4px;">
          Approved Monthly Repayment Schedule (Live Amortization Table)
        </div>
        <table style="width:100%;border-collapse:collapse;font-size:8.4pt;border:1px solid #cbd5e1;">
          <thead>
            <tr style="background:#f1f5f9;border-bottom:1.5px solid #94a3b8;color:#0f172a;">
              <th style="padding:5px 8px;text-align:center;">EMI #</th>
              <th style="padding:5px 8px;text-align:left;">Month</th>
              <th style="padding:5px 8px;text-align:left;">Due Date</th>
              <th style="padding:5px 8px;text-align:right;">Opening Bal.</th>
              <th style="padding:5px 8px;text-align:right;">Principal</th>
              <th style="padding:5px 8px;text-align:right;">Interest</th>
              ${
                showPenaltyCol
                  ? `<th style="padding:5px 8px;text-align:right;">Penalty</th>`
                  : ""
              }
              <th style="padding:5px 8px;text-align:right;">Scheduled EMI</th>
              <th style="padding:5px 8px;text-align:right;">Closing Bal.</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>
      </div>
    `);
  }

  blocks.push(`
    <div style="margin:10px 0 0 0;font-size:9.2pt;line-height:1.55;color:#1e293b;">
      <div style="font-weight:700;margin-bottom:4px;">Standard Terms, Covenants &amp; Repayment Norms:</div>
      <ol style="margin:0;padding-left:18px;">
        <li>Monthly EMI installments as per the sanctioned repayment schedule shall be deducted from payroll or collected via approved remittance (${escHtml(
          payoutModeText
        )} / Salary Deduction).</li>
        <li><strong>Missed / Unpaid Month Adjustment:</strong> ${
          loan.isInterestFree
            ? "Since this facility is 0% Interest-Free, any unpaid or deferred month automatically adjusts the schedule forward without any interest or penalty."
            : `In case an EMI is skipped or remains unpaid in any month, applicable monthly interest and late-payment penalty (${escHtml(
                penaltyNormText
              )}) shall accrue and the live repayment schedule shall adjust automatically.`
        }</li>
        <li>In case of separation / full &amp; final settlement prior to tenure completion, any unpaid principal, accrued interest, and penalty shall be settled against final dues.</li>
        <li>Upon complete settlement of all dues (manual final EMI or auto payroll recovery), the Organization will issue an official <em>Loan Closure &amp; No-Dues Certificate (NOC)</em> to the Employee Document Vault.</li>
      </ol>
    </div>
  `);

  return blocks;
}

function buildClosureHtmlBlocks(params: {
  loan: {
    loanNumber: string;
    kind: string;
    title: string;
    principalAmount: number;
    isInterestFree: boolean;
    interestRateAnnual: number;
    interestType: string;
    totalInterestAmount: number;
    totalPenaltyAmount?: number;
    totalPayableAmount: number;
    totalCollectedAmount: number;
    remainingBalance: number;
    disbursementDate: string | null;
    requestDate: string;
    closedAt: Date | null;
    closureRemarks: string | null;
  };
  employee: {
    empCode: string;
    name: string;
    department: string;
    designation: string;
  };
  installments: Array<{
    installmentNo: number;
    month: string;
    scheduledEmi: number;
    penaltyAmount?: number;
    collectionStatus: string;
    collectedAmount: number;
    collectedDate: string | null;
    paymentMethod: string | null;
    referenceNo: string | null;
    remarks: string | null;
  }>;
  companyName: string;
  primaryColor: string;
}): string[] {
  const { loan, employee, installments, companyName, primaryColor } = params;
  const isAdvance = loan.kind === "SALARY_ADVANCE";
  const facilityLabel = isAdvance ? "Salary Advance" : "Employee Loan";
  const closedDateStr = loan.closedAt
    ? loan.closedAt.toISOString().slice(0, 10)
    : new Date().toISOString().slice(0, 10);

  const paidCount = installments.filter(
    (i) => i.collectionStatus === "COLLECTED" || i.collectionStatus === "PARTIAL"
  ).length;
  const skippedCount = installments.filter(
    (i) => i.collectionStatus === "SKIPPED"
  ).length;
  const totalPenalty = Number(
    loan.totalPenaltyAmount ||
      installments.reduce((sum, i) => sum + Number(i.penaltyAmount || 0), 0)
  );
  const hasAnyPenalty =
    totalPenalty > 0 ||
    installments.some((i) => Number(i.penaltyAmount || 0) > 0);

  const blocks: string[] = [];

  blocks.push(`
    <p style="margin:0 0 10px 0;font-size:10.5pt;line-height:1.6;">
      This is to formally certify that the <strong>${escHtml(
        facilityLabel
      )}</strong> account bearing Reference No. <strong>${escHtml(
    loan.loanNumber
  )}</strong> (<em>${escHtml(loan.title)}</em>), originally sanctioned and disbursed to <strong>${escHtml(
    employee.name
  )}</strong> (${escHtml(employee.empCode)} — ${escHtml(
    employee.designation
  )}, ${escHtml(employee.department)}) on <strong>${escHtml(
    loan.disbursementDate || loan.requestDate
  )}</strong> by <strong>${escHtml(
    companyName
  )}</strong>, stands <strong>FULLY REPAID &amp; COMPLETED (NO DUES)</strong> as of <strong>${escHtml(
    closedDateStr
  )}</strong>.
    </p>
  `);

  blocks.push(`
    <div style="margin:12px 0;border:1px solid #10b981;border-radius:8px;overflow:hidden;">
      <div style="background:#047857;color:#ffffff;padding:7px 12px;font-size:9.5pt;font-weight:700;letter-spacing:0.4px;text-transform:uppercase;">
        Closure &amp; No-Dues Settlement Summary
      </div>
      <table style="width:100%;border-collapse:collapse;font-size:9.5pt;">
        <tbody>
          <tr style="border-bottom:1px solid #d1fae5;">
            <td style="padding:6px 10px;background:#ecfdf5;color:#065f46;font-weight:600;width:26%;">Facility Ref No.</td>
            <td style="padding:6px 10px;font-weight:700;color:#0f172a;width:24%;">${escHtml(
              loan.loanNumber
            )}</td>
            <td style="padding:6px 10px;background:#ecfdf5;color:#065f46;font-weight:600;width:26%;">Account Status</td>
            <td style="padding:6px 10px;font-weight:700;color:#047857;">COMPLETED — NO DUES PENDING</td>
          </tr>
          <tr style="border-bottom:1px solid #d1fae5;">
            <td style="padding:6px 10px;background:#ecfdf5;color:#065f46;font-weight:600;">Original Principal</td>
            <td style="padding:6px 10px;color:#0f172a;font-weight:600;">${escHtml(
              formatINR(loan.principalAmount)
            )}</td>
            <td style="padding:6px 10px;background:#ecfdf5;color:#065f46;font-weight:600;">Total Repayable</td>
            <td style="padding:6px 10px;color:#0f172a;font-weight:600;">${escHtml(
              formatINR(loan.totalPayableAmount)
            )}</td>
          </tr>
          ${
            hasAnyPenalty
              ? `<tr style="border-bottom:1px solid #d1fae5;">
                  <td style="padding:6px 10px;background:#ecfdf5;color:#065f46;font-weight:600;">Interest Accrued</td>
                  <td style="padding:6px 10px;color:#0f172a;">${escHtml(
                    formatINR(loan.totalInterestAmount)
                  )}</td>
                  <td style="padding:6px 10px;background:#ecfdf5;color:#065f46;font-weight:600;">Penalty Paid / Accrued</td>
                  <td style="padding:6px 10px;color:#b45309;font-weight:700;">${escHtml(
                    formatINR(totalPenalty)
                  )}</td>
                </tr>`
              : ""
          }
          <tr style="border-bottom:1px solid #d1fae5;">
            <td style="padding:6px 10px;background:#ecfdf5;color:#065f46;font-weight:600;">Total Collected</td>
            <td style="padding:6px 10px;font-weight:700;color:#047857;">${escHtml(
              formatINR(loan.totalCollectedAmount)
            )}</td>
            <td style="padding:6px 10px;background:#ecfdf5;color:#065f46;font-weight:600;">Outstanding Balance</td>
            <td style="padding:6px 10px;font-weight:700;color:#047857;">${escHtml(
              formatINR(0)
            )} (ZERO DUES)</td>
          </tr>
          <tr>
            <td style="padding:6px 10px;background:#ecfdf5;color:#065f46;font-weight:600;">EMI Installments</td>
            <td style="padding:6px 10px;color:#0f172a;">${paidCount} Collected${
    skippedCount > 0 ? ` • ${skippedCount} Skipped/Deferred` : ""
  }</td>
            <td style="padding:6px 10px;background:#ecfdf5;color:#065f46;font-weight:600;">Closure Date</td>
            <td style="padding:6px 10px;color:#0f172a;font-weight:600;">${escHtml(
              closedDateStr
            )}</td>
          </tr>
        </tbody>
      </table>
    </div>
  `);

  if (installments.length > 0) {
    const ledgerRows = installments
      .map((ins, idx) => {
        const isSkipped = ins.collectionStatus === "SKIPPED";
        const statusBadge = isSkipped
          ? `<span style="color:#b91c1c;font-weight:700;">NOT PAID</span>`
          : ins.collectionStatus === "PARTIAL"
          ? `<span style="color:#1d4ed8;font-weight:700;">PARTIAL</span>`
          : ins.collectionStatus === "COLLECTED"
          ? `<span style="color:#047857;font-weight:700;">COLLECTED</span>`
          : `<span style="color:#64748b;">WAIVED / CLOSED</span>`;

        return `
          <tr style="border-bottom:1px solid #e2e8f0;background:${
            idx % 2 === 1 ? "#f8fafc" : "#ffffff"
          };">
            <td style="padding:5px 8px;text-align:center;font-weight:600;">#${
              ins.installmentNo
            }</td>
            <td style="padding:5px 8px;font-weight:600;">${escHtml(
              formatMonthLabel(ins.month)
            )}</td>
            <td style="padding:5px 8px;text-align:right;">${escHtml(
              formatINR(ins.scheduledEmi)
            )}</td>
            ${
              hasAnyPenalty
                ? `<td style="padding:5px 8px;text-align:right;color:#b45309;">${escHtml(
                    formatINR(ins.penaltyAmount || 0)
                  )}</td>`
                : ""
            }
            <td style="padding:5px 8px;">${statusBadge}</td>
            <td style="padding:5px 8px;text-align:right;font-weight:700;">${escHtml(
              formatINR(ins.collectedAmount)
            )}</td>
            <td style="padding:5px 8px;">${escHtml(
              [ins.collectedDate, ins.paymentMethod, ins.referenceNo]
                .filter(Boolean)
                .join(" • ") || "—"
            )}</td>
            <td style="padding:5px 8px;color:#475569;">${escHtml(
              ins.remarks || "—"
            )}</td>
          </tr>
        `;
      })
      .join("");

    blocks.push(`
      <div style="margin:12px 0;">
        <div style="font-size:9.5pt;font-weight:700;color:${escHtml(
          primaryColor
        )};margin-bottom:5px;text-transform:uppercase;letter-spacing:0.4px;">
          Complete Repayment Statement (Month-by-Month EMI Record)
        </div>
        <table style="width:100%;border-collapse:collapse;font-size:8.3pt;border:1px solid #cbd5e1;">
          <thead>
            <tr style="background:#f1f5f9;border-bottom:1.5px solid #94a3b8;color:#0f172a;">
              <th style="padding:5px 8px;text-align:center;">#</th>
              <th style="padding:5px 8px;text-align:left;">Month</th>
              <th style="padding:5px 8px;text-align:right;">Scheduled EMI</th>
              ${
                hasAnyPenalty
                  ? `<th style="padding:5px 8px;text-align:right;">Penalty</th>`
                  : ""
              }
              <th style="padding:5px 8px;text-align:left;">Status</th>
              <th style="padding:5px 8px;text-align:right;">Collected</th>
              <th style="padding:5px 8px;text-align:left;">Date &amp; Mode</th>
              <th style="padding:5px 8px;text-align:left;">Remarks</th>
            </tr>
          </thead>
          <tbody>
            ${ledgerRows}
          </tbody>
        </table>
      </div>
    `);
  }

  if (loan.closureRemarks) {
    blocks.push(
      `<p style="margin:8px 0 0 0;font-size:9.5pt;color:#334155;"><strong>Settlement Note:</strong> ${escHtml(
        loan.closureRemarks
      )}</p>`
    );
  }

  blocks.push(`
    <p style="margin:10px 0 0 0;font-size:9.5pt;line-height:1.55;color:#1e293b;">
      No further claim, lien, or salary recovery remains pending with respect to Reference No. <strong>${escHtml(
        loan.loanNumber
      )}</strong>. This Closure &amp; No-Dues Certificate is issued for official employee records and saved in the Employee Document Vault.
    </p>
  `);

  return blocks;
}

async function assembleLoanLetterPayload(params: {
  loanId: string;
  docType: "SANCTION" | "CLOSURE";
  overrideRequiresESign?: boolean;
  letterheadId?: string | null;
}) {
  const loan = await prisma.employeeLoan.findUnique({
    where: { id: params.loanId },
    include: {
      employee: {
        include: {
          user: { select: { id: true, role: true, email: true } },
        },
      },
      installments: {
        orderBy: [{ installmentNo: "asc" }, { month: "asc" }],
      },
    },
  });

  if (!loan || !loan.employee) {
    throw new Error("Loan record or linked employee not found.");
  }

  const emp = loan.employee;
  const orgCtx = await getActiveOrganizationContext();
  const empOrg = resolveEmployeeOrganization(
    emp,
    orgCtx.allOrganizations,
    orgCtx.activeOrganization
  );
  const { organization, template: activeLhTpl } =
    await resolveLetterheadByIdOrDefault(
      params.letterheadId,
      undefined,
      empOrg.id
    );
  const lh = activeLhTpl.config;
  const year = new Date().getFullYear();
  const shortSeq = loan.loanNumber.split("/").pop() || emp.empCode;
  const isSanction = params.docType === "SANCTION";
  const isAdvance = loan.kind === "SALARY_ADVANCE";

  const requiresESign =
    typeof params.overrideRequiresESign === "boolean"
      ? params.overrideRequiresESign
      : isSanction
      ? loan.sanctionLetterRequiresESign
      : loan.closureLetterRequiresESign;

  const recipient: Partial<RecipientProfile> = {
    employeeId: emp.id,
    userId: emp.user?.id || null,
    empCode: emp.empCode,
    name: emp.name,
    firstName: emp.firstName || emp.name.split(/\s+/)[0] || emp.name,
    lastName: emp.lastName || emp.name.split(/\s+/).slice(1).join(" "),
    role: emp.user?.role || "EMPLOYEE",
    gender: emp.gender || "",
    maritalStatus: emp.maritalStatus || "",
    designation: emp.designation || "Executive",
    department: emp.department || "Operations",
    employeeType: emp.employeeType || "Permanent",
    email: emp.workEmail || emp.email || emp.user?.email || "",
    phone: emp.workPhone || emp.phone || "",
    address: emp.address || "",
    city: emp.city || "",
    state: emp.state || "",
    country: emp.country || "India",
    zip: emp.zip || "",
  };

  const g = String(emp.gender || "").toLowerCase();
  const honorific =
    g === "female" ? "Ms." : g === "male" ? "Mr." : "Mx.";

  const issueDate = isSanction
    ? loan.disbursementDate ||
      loan.requestDate ||
      new Date().toISOString().slice(0, 10)
    : loan.closedAt
    ? loan.closedAt.toISOString().slice(0, 10)
    : new Date().toISOString().slice(0, 10);

  const documentTitle = isSanction
    ? "EMPLOYEE LOAN / SALARY ADVANCE SANCTION LETTER"
    : isAdvance
    ? "SALARY ADVANCE CLOSURE & NO-DUES CERTIFICATE (NOC)"
    : "LOAN CLOSURE & NO-DUES CERTIFICATE (NOC)";

  const subjectLine = isSanction
    ? `Sanction of ${loan.title} (${loan.loanNumber}) — ${emp.name} (${emp.empCode})`
    : `Full Repayment & Closure Certificate (NOC) for ${loan.title} (${loan.loanNumber}) — ${emp.name} (${emp.empCode})`;

  const refNumber = isSanction
    ? `HR/${isAdvance ? "ADV" : "LN"}/${year}/${shortSeq}`
    : `HR/NOC/${year}/${shortSeq}`;

  const acceptanceLabel = isSanction
    ? "Accepted & Signed By Borrower / Employee"
    : "Acknowledged & Signed By Recipient";

  const blocks = isSanction
    ? buildSanctionHtmlBlocks({
        loan,
        employee: emp,
        installments: loan.installments,
        companyName: organization.companyName,
        primaryColor: lh.primaryColor || "#4f46e5",
      })
    : buildClosureHtmlBlocks({
        loan,
        employee: emp,
        installments: loan.installments,
        companyName: organization.companyName,
        primaryColor: lh.primaryColor || "#4f46e5",
      });

  const built = buildStandaloneDocumentHtmlDataUrl({
    letterhead: lh,
    orgLogoUrl: organization.companyLogo,
    documentTitle,
    subjectLine,
    refNumber,
    issueDate,
    recipient,
    honorific,
    showRecipientBlock: true,
    showCandidateAcceptance: isSanction ? true : requiresESign,
    acceptanceLabel,
    allowRecipientESign: requiresESign,
    renderedBody: "",
    importedHtmlBlocks: blocks,
    showRefBarOverride: true,
    showDateBarOverride: true,
    showSignatoryBlock: true,
  });

  const slug = `${
    isSanction ? "sanction-letter" : "closure-noc"
  }-${loan.loanNumber}-${emp.empCode}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  const title = isSanction
    ? `${isAdvance ? "Salary Advance" : "Loan"} Sanction Letter (${loan.loanNumber}) — ${loan.title}`
    : `${isAdvance ? "Salary Advance" : "Loan"} Closure & NOC Certificate (${loan.loanNumber}) — ${loan.title}`;

  const description = isSanction
    ? `Sanctioned ${isAdvance ? "Salary Advance" : "Loan"} letterhead & ${loan.tenureMonths}-month EMI schedule (${formatINR(loan.totalPayableAmount)})`
    : `Full repayment Closure & No-Dues Certificate (Collected: ${formatINR(loan.totalCollectedAmount)}, Balance: ₹0)`;

  return {
    loan,
    emp,
    isSanction,
    requiresESign,
    title,
    description,
    fileName: `${slug}.pdf`,
    mimeType: "text/html" as const,
    fileDataUrl: built.dataUrl,
    sizeBytes: built.sizeBytes,
    acceptanceLabel,
  };
}

export async function buildSanctionLetterPreviewPayload(params: {
  loanId: string;
  letterheadId?: string | null;
}) {
  const assembled = await assembleLoanLetterPayload({
    loanId: params.loanId,
    docType: "SANCTION",
    overrideRequiresESign: true,
    letterheadId: params.letterheadId,
  });
  return {
    employeeId: assembled.emp.id,
    title: assembled.title,
    description: assembled.description,
    fileName: assembled.fileName,
    mimeType: assembled.mimeType,
    fileDataUrl: assembled.fileDataUrl,
    sizeBytes: assembled.sizeBytes,
    acceptanceLabel: assembled.acceptanceLabel,
    existingSanctionDocumentId: assembled.loan.sanctionDocumentId || null,
  };
}

export async function signAndSaveSanctionLetterToVault(params: {
  loanId: string;
  signatureDataUrl: string;
  signerName: string;
  signerEmail: string;
  signerRole: string;
  letterheadId?: string | null;
}) {
  const assembled = await assembleLoanLetterPayload({
    loanId: params.loanId,
    docType: "SANCTION",
    overrideRequiresESign: true,
    letterheadId: params.letterheadId,
  });

  const signedAt = new Date();
  const embedded = embedRecipientESignatureIntoDataUrl(
    assembled.fileDataUrl,
    assembled.mimeType,
    {
      signatureDataUrl: params.signatureDataUrl,
      signedByName: params.signerName,
      signedByRole: params.signerRole,
      signedByEmail: params.signerEmail,
      signedAtIso: signedAt.toISOString(),
      label: assembled.acceptanceLabel,
    }
  );

  let existingDoc: { id: string; eSignStatus: string } | null = null;
  if (assembled.loan.sanctionDocumentId) {
    existingDoc = await prisma.employeeDocument.findUnique({
      where: { id: assembled.loan.sanctionDocumentId },
      select: { id: true, eSignStatus: true },
    });
  }

  let docRecord;
  if (existingDoc && existingDoc.eSignStatus !== "SIGNED") {
    docRecord = await prisma.employeeDocument.update({
      where: { id: existingDoc.id },
      data: {
        title: assembled.title,
        description: assembled.description,
        fileName: assembled.fileName,
        mimeType: embedded.mimeType,
        fileSize: embedded.fileSizeBytes,
        fileDataUrl: embedded.fileDataUrl,
        allowDownload: true,
        requiresESign: true,
        eSignAllowedRoles: "[]",
        eSignStatus: "SIGNED",
        eSignLabel: assembled.acceptanceLabel,
        eSignedAt: signedAt,
        eSignedByName: params.signerName,
        eSignedByEmail: params.signerEmail,
        eSignedByRole: params.signerRole,
        eSignatureDataUrl: params.signatureDataUrl,
        uploadedByName: params.signerName,
        uploadedByRole: params.signerRole,
        status: "APPROVED",
      },
    });
  } else {
    docRecord = await prisma.employeeDocument.create({
      data: {
        employeeId: assembled.emp.id,
        category: "LOAN_ADVANCE_DOC",
        title: assembled.title,
        description: assembled.description,
        fileName: assembled.fileName,
        mimeType: embedded.mimeType,
        fileSize: embedded.fileSizeBytes,
        fileDataUrl: embedded.fileDataUrl,
        allowDownload: true,
        requiresESign: true,
        eSignAllowedRoles: "[]",
        eSignStatus: "SIGNED",
        eSignLabel: assembled.acceptanceLabel,
        eSignedAt: signedAt,
        eSignedByName: params.signerName,
        eSignedByEmail: params.signerEmail,
        eSignedByRole: params.signerRole,
        eSignatureDataUrl: params.signatureDataUrl,
        uploadedByName: params.signerName,
        uploadedByRole: params.signerRole,
        status: "APPROVED",
      },
    });
  }

  await prisma.employeeLoan.update({
    where: { id: assembled.loan.id },
    data: {
      sanctionDocumentId: docRecord.id,
      sanctionLetterRequiresESign: true,
    },
  });

  return docRecord;
}

export async function issueLoanLetterToVault(params: {
  loanId: string;
  docType: "SANCTION" | "CLOSURE";
  uploadedByName: string;
  uploadedByRole: string;
  overrideRequiresESign?: boolean;
  letterheadId?: string | null;
}) {
  const assembled = await assembleLoanLetterPayload({
    loanId: params.loanId,
    docType: params.docType,
    overrideRequiresESign: params.overrideRequiresESign,
    letterheadId: params.letterheadId,
  });

  const existingDocId = assembled.isSanction
    ? assembled.loan.sanctionDocumentId
    : assembled.loan.closureDocumentId;
  let existingDoc: { id: string; eSignStatus: string } | null = null;
  if (existingDocId) {
    existingDoc = await prisma.employeeDocument.findUnique({
      where: { id: existingDocId },
      select: { id: true, eSignStatus: true },
    });
  }

  let docRecord;
  if (existingDoc && existingDoc.eSignStatus !== "SIGNED") {
    docRecord = await prisma.employeeDocument.update({
      where: { id: existingDoc.id },
      data: {
        title: assembled.title,
        description: assembled.description,
        fileName: assembled.fileName,
        mimeType: assembled.mimeType,
        fileSize: assembled.sizeBytes,
        fileDataUrl: assembled.fileDataUrl,
        allowDownload: true,
        requiresESign: assembled.requiresESign,
        eSignAllowedRoles: assembled.requiresESign ? "[]" : null,
        eSignStatus: assembled.requiresESign ? "PENDING" : "NONE",
        eSignLabel: assembled.acceptanceLabel,
        uploadedByName: params.uploadedByName,
        uploadedByRole: params.uploadedByRole,
        status: "APPROVED",
      },
    });
  } else {
    docRecord = await prisma.employeeDocument.create({
      data: {
        employeeId: assembled.emp.id,
        category: "LOAN_ADVANCE_DOC",
        title: assembled.title,
        description: assembled.description,
        fileName: assembled.fileName,
        mimeType: assembled.mimeType,
        fileSize: assembled.sizeBytes,
        fileDataUrl: assembled.fileDataUrl,
        allowDownload: true,
        requiresESign: assembled.requiresESign,
        eSignAllowedRoles: assembled.requiresESign ? "[]" : null,
        eSignStatus: assembled.requiresESign ? "PENDING" : "NONE",
        eSignLabel: assembled.acceptanceLabel,
        uploadedByName: params.uploadedByName,
        uploadedByRole: params.uploadedByRole,
        status: "APPROVED",
      },
    });
  }

  await prisma.employeeLoan.update({
    where: { id: assembled.loan.id },
    data: assembled.isSanction
      ? {
          sanctionDocumentId: docRecord.id,
          sanctionLetterRequiresESign: assembled.requiresESign,
        }
      : {
          closureDocumentId: docRecord.id,
          closureLetterRequiresESign: assembled.requiresESign,
        },
  });

  return docRecord;
}
