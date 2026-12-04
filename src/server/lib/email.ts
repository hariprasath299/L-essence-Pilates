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

// Plain text, on-voice (plain, honest, lightly wry, no exclamation marks).

// Phase 5: dunning. The retry cadence stated here (once more in three days)
// matches the Stripe Dashboard smart-retry setting on the go-live checklist.
export function paymentFailedEmail(name: string, link: string): Omit<EmailMessage, 'to'> {
  return {
    subject: "Your weekly payment didn't go through",
    text: [
      `Hi ${name},`,
      '',
      "This week's membership payment didn't go through. Nothing is paused — you can keep booking as usual while it sorts itself out.",
      '',
      "We'll try the card once more in three days. If a new card is the fix, use this link — no sign-in needed:",
      '',
      link,
      '',
      'The link works once and expires in seven days.',
      '',
      "L'Essence Pilates",
    ].join('\n'),
  };
}

// Phase 6: the waitlist's two moments — promoted in, or skipped over. The
// only booking emails in the spec; confirmations are deliberately absent.

export function waitlistPromotedEmail(
  name: string,
  sessionLabel: string,
): Omit<EmailMessage, 'to'> {
  return {
    subject: "A place opened up — you're in",
    text: [
      `Hi ${name},`,
      '',
      `A place opened in ${sessionLabel}, and you were next on the list. It's yours — a credit has been used and the booking is confirmed.`,
      '',
      'If plans have changed, cancel like any other booking: more than 12 hours before the class, the credit comes back.',
      '',
      "L'Essence Pilates",
    ].join('\n'),
  };
}

export type WaitlistSkipReason = 'no_credit' | 'one_per_day';

export function waitlistSkippedEmail(
  name: string,
  sessionLabel: string,
  reason: WaitlistSkipReason,
): Omit<EmailMessage, 'to'> {
  const why =
    reason === 'no_credit'
      ? 'your account had no credit to book it with'
      : "Unlimited covers one class a day and you're already booked that day";
  return {
    subject: "Your place came up — we couldn't book you",
    text: [
      `Hi ${name},`,
      '',
      `A place opened in ${sessionLabel} and you were next on the list, but ${why} — so it went to the next person. You're off the waitlist for this one.`,
      '',
      "If that's not how you wanted it to go, the timetable is always open for another booking.",
      '',
      "L'Essence Pilates",
    ].join('\n'),
  };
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
