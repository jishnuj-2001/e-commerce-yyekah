import { MARKET_COOKIE, MARKET_INTRO_STORAGE_KEY } from "@/lib/markets";

/**
 * Runs before React — applies ?market= for Meta/email links on static export.
 * Must stay dependency-free (inlined in layout <script>).
 */
export function marketDeepLinkInlineScript(): string {
  const cookie = MARKET_COOKIE;
  const introKey = MARKET_INTRO_STORAGE_KEY;
  return `(function(){try{var p=new URLSearchParams(location.search);var m=p.get("market");if(!m)return;m=m.trim().toLowerCase();if(!/^[a-z0-9-]{1,32}$/.test(m))return;document.cookie=${JSON.stringify(cookie)}+"="+encodeURIComponent(m)+"; path=/; max-age=31536000; SameSite=Lax";try{sessionStorage.setItem(${JSON.stringify(introKey)},m);}catch(e){}p.delete("market");var q=p.toString();history.replaceState(null,"",location.pathname+(q?"?"+q:"")+location.hash);}catch(e){}})();`;
}
