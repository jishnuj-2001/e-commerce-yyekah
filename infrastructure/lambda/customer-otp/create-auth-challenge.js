const { SESClient, SendTemplatedEmailCommand } = require('@aws-sdk/client-ses');

const ses = new SESClient({});

function sixDigitCode() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

/**
 * Cognito CreateAuthChallenge — 6-digit OTP via SES template yyekah-auth-otp.
 * @type {import('aws-lambda').CreateAuthChallengeTriggerHandler}
 */
exports.handler = async (event) => {
  if (event.request.challengeName !== 'CUSTOM_CHALLENGE') {
    return event;
  }

  const email = String(
    event.request.userAttributes?.email ||
      event.request.userName ||
      '',
  )
    .trim()
    .toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    console.error('create-auth-challenge: invalid email, skip SES');
    return event;
  }
  const code = sixDigitCode();
  const codeDisplay =
    code.length === 6 ? `${code.slice(0, 3)} ${code.slice(3)}` : code;
  const from = process.env.FROM_EMAIL || 'hello@yyekah.com';
  const template = process.env.OTP_TEMPLATE || 'yyekah-auth-otp';
  const logoUrl =
    process.env.LOGO_URL ||
    'https://d3dkk5ij56181z.cloudfront.net/brand/logo-ink.png';

  event.response.publicChallengeParameters = { email };
  event.response.privateChallengeParameters = { answer: code };
  event.response.challengeMetadata = 'YYEKAH_EMAIL_OTP';

  try {
    await ses.send(
      new SendTemplatedEmailCommand({
        Source: `YYEKAH <${from}>`,
        Destination: { ToAddresses: [email] },
        Template: template,
        TemplateData: JSON.stringify({ code, codeDisplay, logoUrl }),
      }),
    );
  } catch (err) {
    console.error('create-auth-challenge SES send failed', err);
    throw err;
  }

  return event;
};
