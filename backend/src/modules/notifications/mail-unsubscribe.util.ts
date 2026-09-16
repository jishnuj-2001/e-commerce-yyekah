import * as jwt from 'jsonwebtoken';

const PURPOSE = 'announce-unsub';

export function signAnnouncementUnsubToken(
  email: string,
  secret: string,
): string {
  return jwt.sign(
    { email: email.trim().toLowerCase(), purpose: PURPOSE },
    secret,
    { expiresIn: '730d' },
  );
}

export function verifyAnnouncementUnsubToken(
  token: string,
  secret: string,
): string | null {
  try {
    const payload = jwt.verify(token, secret) as {
      email?: string;
      purpose?: string;
    };
    if (payload.purpose !== PURPOSE || !payload.email?.includes('@')) {
      return null;
    }
    return payload.email.trim().toLowerCase();
  } catch {
    return null;
  }
}
