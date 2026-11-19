export interface InviteEmailPayload {
  recipientName: string;
  recipientEmail: string;
  roleLabel: string;
  companyName: string;
  brandName: string;
  inviteUrl: string;
  invitedByName: string;
}

export function buildInviteEmailContent(payload: InviteEmailPayload) {
  const subject = `You're invited to join ${payload.companyName} on ${payload.brandName}`;
  const textBody = [
    `Hello ${payload.recipientName},`,
    ``,
    `${payload.invitedByName} has invited you to access ${payload.companyName} (${payload.brandName}) with the role: ${payload.roleLabel}.`,
    ``,
    `Click the secure link below to set your own password and sign in to your account:`,
    `${payload.inviteUrl}`,
    ``,
    `Note: This invitation link is valid for 7 days.`,
    ``,
    `Regards,`,
    `${payload.companyName} HR & Administration`,
  ].join("\n");

  const mailtoUrl = `mailto:${encodeURIComponent(
    payload.recipientEmail
  )}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(textBody)}`;

  return {
    subject,
    textBody,
    mailtoUrl,
  };
}

export async function trySendInviteEmail(payload: InviteEmailPayload): Promise<{
  sent: boolean;
  provider: string;
  mailtoUrl: string;
  subject: string;
  textBody: string;
}> {
  const { subject, textBody, mailtoUrl } = buildInviteEmailContent(payload);

  // Optional Resend HTTP email integration if RESEND_API_KEY is configured
  const resendKey = process.env.RESEND_API_KEY;
  const fromEmail = process.env.INVITE_FROM_EMAIL || "onboarding@resend.dev";
  if (resendKey) {
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: `${payload.companyName} <${fromEmail}>`,
          to: [payload.recipientEmail],
          subject,
          text: textBody,
        }),
      });
      if (res.ok) {
        return { sent: true, provider: "RESEND", mailtoUrl, subject, textBody };
      }
    } catch (err) {
      console.warn("Resend invite fallback to direct link/mailto:", err);
    }
  }

  return {
    sent: false,
    provider: "DIRECT_LINK_AND_MAILTO",
    mailtoUrl,
    subject,
    textBody,
  };
}
