const { SESClient, SendTemplatedEmailCommand } = require('@aws-sdk/client-ses');

const ses = new SESClient({});

function fourDigitCode() {
  return String(Math.floor(1000 + Math.random() * 9000));
}

/**
 * Cognito CreateAuthChallenge — 4-digit OTP via SES template yyekah-auth-otp.
 * @type {import('aws-lambda').CreateAuthChallengeTriggerHandler}
 */
exports.handler = async (event) => {
  if (event.request.challengeName !== 'CUSTOM_CHALLENGE') {
    return event;
  }

  const email =
    event.request.userAttributes?.email ||
    event.request.userName ||
    '';
  const code = fourDigitCode();
  const from = process.env.FROM_EMAIL || 'hello@yyekah.com';
  const template = process.env.OTP_TEMPLATE || 'yyekah-auth-otp';
  const logoUrl =
    process.env.LOGO_URL ||
    'https://d3dkk5ij56181z.cloudfront.net/brand/logo-ink.png';

  event.response.publicChallengeParameters = { email };
  event.response.privateChallengeParameters = { answer: code };
  event.response.challengeMetadata = 'YYEKAH_EMAIL_OTP';

  if (!email) {
    console.error('create-auth-challenge: missing email');
    return event;
  }

  try {
    await ses.send(
      new SendTemplatedEmailCommand({
        Source: `YYEKAH <${from}>`,
        Destination: { ToAddresses: [email] },
        Template: template,
        TemplateData: JSON.stringify({ code, logoUrl }),
      }),
    );
  } catch (err) {
    console.error('create-auth-challenge SES send failed', err);
    throw err;
  }

  return event;
};
