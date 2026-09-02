export function isCognitoAuthMode() {
  return (
    (process.env.NEXT_PUBLIC_AUTH_MODE || "mock").toLowerCase() === "cognito"
  );
}
