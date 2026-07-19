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

// Phase 4: presale lifecycle. Plain text, on-voice (plain, honest, lightly
// wry, no exclamation marks). Prices restated here are from MASTER-PROMPT.

export function presaleConfirmationEmail(
  name: string,
  sequence: number,
  legalUrl: string,
): Omit<EmailMessage, 'to'> {
  return {
    subject: `Founding member #${sequence} of 100`,
    text: [
      `Hi ${name},`,
      '',
      `Founding member #${sequence} of 100 — that's you. Here's what you've agreed to, in plain terms:`,
      '',
      'Nothing today. Your card is saved, not charged.',
      'From Monday 5 October: $42 a week for Two-a-week, locked for 12 months.',
      "If we don't open by 1 November, every founding payment is refunded in full, automatically, without being asked.",
      '',
      `The full terms live at ${legalUrl}.`,
      '',
      'See you on opening day.',
      '',
      "L'Essence Pilates",
    ].join('\n'),
  };
}

export function presaleMissedOutEmail(name: string): Omit<EmailMessage, 'to'> {
  return {
    subject: 'The hundredth membership sold first',
    text: [
      `Hi ${name},`,
      '',
      "We're sorry — by the time your card save went through, all 100 founding memberships were taken. Your card has not been charged and will not be.",
      '',
      "Standard memberships open with the studio on Monday 5 October, and we'd still be glad to see you.",
      '',
      "L'Essence Pilates",
    ].join('\n'),
  };
}

export function presaleRefundEmail(name: string): Omit<EmailMessage, 'to'> {
  return {
    subject: "We didn't open on time — your refund is on its way",
    text: [
      `Hi ${name},`,
      '',
      "We promised a full automatic refund if the studio wasn't open by 1 November. We weren't, so we've kept the promise: your founding membership is cancelled and anything already charged is on its way back to your card. No action needed.",
      '',
      "We're sorry it ended this way.",
      '',
      "L'Essence Pilates",
    ].join('\n'),
  };
}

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
