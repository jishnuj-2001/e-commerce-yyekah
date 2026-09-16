/** Public hostnames for storefront / console / API per CDK env. */

export interface EnvDomainHosts {
  /** e.g. dev.yyekah.com or www.yyekah.com */
  storefront: string;
  /** e.g. console.dev.yyekah.com or console.yyekah.com */
  console: string;
  /** e.g. api.dev.yyekah.com or api.yyekah.com */
  api: string;
  /** e.g. assets.dev.yyekah.com or assets.yyekah.com */
  assets: string;
  /** ACM primary name (CloudFront cert in us-east-1). */
  certPrimary: string;
  /** ACM subject alternative names. */
  certSans: string[];
}

/**
 * Nested non-prod: `{env}.root`, `console.{env}.root`, `api.{env}.root`.
 * Prod: `www.root`, `console.root`, `api.root` (apex left for later Alias).
 */
export function hostsForEnv(
  envName: string,
  rootDomain: string,
): EnvDomainHosts {
  const root = rootDomain.replace(/^\.+|\.+$/g, "").toLowerCase();
  if (!root) {
    throw new Error("rootDomain is empty");
  }

  if (envName === "prod") {
    return {
      storefront: `www.${root}`,
      console: `console.${root}`,
      api: `api.${root}`,
      assets: `assets.${root}`,
      certPrimary: root,
      certSans: [`*.${root}`],
    };
  }

  // dev, qa, …  assets.{env}.root is covered by SAN *.{env}.root
  const storefront = `${envName}.${root}`;
  return {
    storefront,
    console: `console.${envName}.${root}`,
    api: `api.${envName}.${root}`,
    assets: `assets.${envName}.${root}`,
    certPrimary: storefront,
    certSans: [`*.${storefront}`],
  };
}
