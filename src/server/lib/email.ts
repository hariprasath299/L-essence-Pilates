import { Resend } from 'resend';

type EmailMessage = { to: string; subject: string; text: string };

// Resend wrapper. Without RESEND_API_KEY (local dev, or until the domain is
// verified) the full message is printed to the console instead — the reset
// link in it is clickable straight from the terminal.
export async function sendEmail({ to, subject, text }: EmailMessage): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM ?? "L'Essence Pilates <dev@localhost>";

  if (!apiKey) {
    console.log(`[email — console mode]\nFrom: ${from}\nTo: ${to}\nSubject: ${subject}\n\n${text}\n`);
    return;
  }

  const resend = new Resend(apiKey);
  const { error } = await resend.emails.send({ from, to, subject, text });
  if (error) {
    throw new Error(`Resend refused the email: ${error.message}`);
  }
}

// First template (Phase 3): password reset. Plain text, one link, on-voice.
export function passwordResetEmail(name: string, link: string): Omit<EmailMessage, 'to'> {
  return {
    subject: 'Reset your password',
    text: [
      `Hi ${name},`,
      '',
      "Someone asked to reset the password on your L'Essence Pilates account. If it was you, use this link within the hour:",
      '',
      link,
      '',
      "If it wasn't you, ignore this email — your password stays as it is.",
      '',
      "L'Essence Pilates",
    ].join('\n'),
  };
}
