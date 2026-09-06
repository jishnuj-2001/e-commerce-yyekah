/**
 * Cognito DefineAuthChallenge — issue one CUSTOM_CHALLENGE, then tokens on success.
 * @type {import('aws-lambda').DefineAuthChallengeTriggerHandler}
 */
exports.handler = async (event) => {
  const session = event.request.session || [];

  if (session.length === 0) {
    event.response.issueTokens = false;
    event.response.failAuthentication = false;
    event.response.challengeName = 'CUSTOM_CHALLENGE';
    return event;
  }

  const last = session[session.length - 1];
  if (
    last.challengeName === 'CUSTOM_CHALLENGE' &&
    last.challengeResult === true
  ) {
    event.response.issueTokens = true;
    event.response.failAuthentication = false;
    return event;
  }

  // Wrong answer or unexpected state — fail closed (no endless retries).
  event.response.issueTokens = false;
  event.response.failAuthentication = true;
  return event;
};
