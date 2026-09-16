/** Gmail web compose — avoids Windows opening Outlook via mailto:. */

export function gmailComposeUrl(opts: {
  to?: string | string[];
  bcc?: string | string[];
  cc?: string | string[];
  subject?: string;
  body?: string;
}): string {
  const params = new URLSearchParams({ view: "cm", fs: "1" });
  const join = (v?: string | string[]) =>
    Array.isArray(v) ? v.filter(Boolean).join(",") : v?.trim() || "";
  const to = join(opts.to);
  const bcc = join(opts.bcc);
  const cc = join(opts.cc);
  if (to) params.set("to", to);
  if (bcc) params.set("bcc", bcc);
  if (cc) params.set("cc", cc);
  if (opts.subject?.trim()) params.set("su", opts.subject.trim());
  if (opts.body?.trim()) params.set("body", opts.body.trim());
  return `https://mail.google.com/mail/?${params.toString()}`;
}
