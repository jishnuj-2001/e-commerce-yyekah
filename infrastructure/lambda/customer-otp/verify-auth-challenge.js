/**
 * Cognito VerifyAuthChallengeResponse — compare shopper answer to private OTP.
 * @type {import('aws-lambda').VerifyAuthChallengeResponseTriggerHandler}
 */
exports.handler = async (event) => {
  const expected = event.request.privateChallengeParameters?.answer || '';
  const answer = (event.request.challengeAnswer || '').trim();
  event.response.answerCorrect = expected.length > 0 && expected === answer;
  return event;
};
