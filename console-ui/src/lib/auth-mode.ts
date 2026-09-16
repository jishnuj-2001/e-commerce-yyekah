import { getAuthMode } from "@/lib/runtime-config";

export function isCognitoAuthMode() {
  return getAuthMode() === "cognito";
}
