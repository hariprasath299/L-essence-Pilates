// Structured logging for the unattended paths — webhooks and crons (PHASE-8
// task 4). One JSON object per line, which is what Vercel's log drains can
// actually filter on; the alternative is grepping prose at 2am when a
// member's payment did not grant them credits.
//
// Never log a note, a token, a secret, or an email body — ids and outcomes
// only. What goes here should be safe to read over someone's shoulder.

type Fields = Record<string, unknown>;

export function logEvent(channel: 'webhook' | 'cron', fields: Fields): void {
  console.log(JSON.stringify({ at: new Date().toISOString(), channel, ...fields }));
}
