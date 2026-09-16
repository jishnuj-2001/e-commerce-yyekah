export type PublicRuntimeConfig = {
  apiUrl?: string;
  storefrontUrl?: string;
  authMode?: "mock" | "cognito";
  cognitoRegion?: string;
  cognitoUserPoolId?: string;
  cognitoCustomerPoolId?: string;
  cognitoClientId?: string;
  cognitoStorefrontClientId?: string;
  cognitoStaffClientId?: string;
  storefrontTestAuth?: boolean;
  useApiCatalog?: boolean;
  releaseId?: string;
};

declare global {
  interface Window {
    __YYEKAH_RUNTIME_CONFIG__?: PublicRuntimeConfig;
  }
}

const LOCAL_API_URL = "http://localhost:4000/api";
const LOCAL_STOREFRONT_URL = "http://localhost:3000";

function runtime(): PublicRuntimeConfig {
  if (typeof window === "undefined") return {};
  const value = window.__YYEKAH_RUNTIME_CONFIG__;
  return value && typeof value === "object" ? value : {};
}

function text(value: unknown, fallback: string): string {
  return typeof value === "string" && value.trim() ? value.trim() : fallback;
}

function publicUrl(value: unknown, fallback: string): string {
  const candidate = text(value, fallback).replace(/\/+$/, "");
  try {
    const url = new URL(candidate);
    return url.protocol === "http:" || url.protocol === "https:"
      ? candidate
      : fallback;
  } catch {
    return fallback;
  }
}

function envFlag(value: string | undefined, fallback = false): boolean {
  if (value == null) return fallback;
  return ["1", "true", "yes"].includes(value.trim().toLowerCase());
}

export function getApiUrl(): string {
  return publicUrl(
    runtime().apiUrl,
    process.env.NEXT_PUBLIC_API_URL || LOCAL_API_URL,
  );
}

export function getStorefrontUrl(): string {
  return publicUrl(
    runtime().storefrontUrl,
    process.env.NEXT_PUBLIC_STOREFRONT_URL || LOCAL_STOREFRONT_URL,
  );
}

export function getAuthMode(): "mock" | "cognito" {
  const value = text(
    runtime().authMode,
    process.env.NEXT_PUBLIC_AUTH_MODE ||
      process.env.NEXT_PUBLIC_STAFF_AUTH_MODE ||
      "mock",
  ).toLowerCase();
  return value === "cognito" ? "cognito" : "mock";
}

export function getCognitoConfig() {
  const config = runtime();
  return {
    region: text(
      config.cognitoRegion,
      process.env.NEXT_PUBLIC_COGNITO_REGION ||
        process.env.NEXT_PUBLIC_AWS_REGION ||
        process.env.NEXT_PUBLIC_STAFF_COGNITO_REGION ||
        "ap-south-1",
    ),
    userPoolId: text(
      config.cognitoCustomerPoolId || config.cognitoUserPoolId,
      process.env.NEXT_PUBLIC_COGNITO_CUSTOMER_POOL_ID ||
        process.env.NEXT_PUBLIC_COGNITO_USER_POOL_ID ||
        "",
    ),
    clientId: text(
      config.cognitoStorefrontClientId || config.cognitoClientId,
      process.env.NEXT_PUBLIC_COGNITO_CLIENT_ID_STOREFRONT ||
        process.env.NEXT_PUBLIC_COGNITO_CLIENT_ID ||
        "",
    ),
    staffClientId: text(
      config.cognitoStaffClientId || config.cognitoClientId,
      process.env.NEXT_PUBLIC_STAFF_COGNITO_CLIENT_ID ||
        process.env.NEXT_PUBLIC_COGNITO_CLIENT_ID ||
        "",
    ),
  };
}

export function isStorefrontTestAuthConfigured(): boolean {
  const value = runtime().storefrontTestAuth;
  return typeof value === "boolean"
    ? value
    : envFlag(process.env.NEXT_PUBLIC_STOREFRONT_TEST_AUTH);
}

export function isApiCatalogConfigured(): boolean {
  const value = runtime().useApiCatalog;
  return typeof value === "boolean"
    ? value
    : envFlag(process.env.NEXT_PUBLIC_USE_API_CATALOG);
}

export function getReleaseId(): string {
  return text(
    runtime().releaseId,
    process.env.NEXT_PUBLIC_BUILD_ID || process.env.NEXT_PUBLIC_RELEASE_ID || "",
  );
}

