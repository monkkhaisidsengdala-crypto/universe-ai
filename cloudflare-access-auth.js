import { verifyOidcJwt } from "./oidc-jwt-verifier-core.js";

const JWKS_CACHE_TTL_MS = 5 * 60 * 1000;
let cachedJwks = null;
let cachedJwksFor = "";
let cachedJwksAt = 0;
const refreshesInFlight = new Map();

function configuredTeamDomain(value) {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password ||
        url.port || url.pathname !== "/" || url.search || url.hash ||
        !/^[a-z0-9-]+\.cloudflareaccess\.com$/i.test(url.hostname)) return null;
    return url.origin;
  } catch {
    return null;
  }
}

async function loadAccessJwks(teamDomain, fetchImpl, forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && cachedJwks && cachedJwksFor === teamDomain &&
      now - cachedJwksAt < JWKS_CACHE_TTL_MS) return cachedJwks;

  const existingRefresh = refreshesInFlight.get(teamDomain);
  if (existingRefresh) return existingRefresh;

  const refreshPromise = (async () => {
    const response = await fetchImpl(teamDomain + "/cdn-cgi/access/certs", {
      method: "GET",
      headers: { accept: "application/json" },
      redirect: "error"
    });
    if (!response.ok) throw new Error("ACCESS_JWKS_UNAVAILABLE");
    const value = await response.json();
    if (!value || !Array.isArray(value.keys) || value.keys.length < 1 || value.keys.length > 20) {
      throw new Error("ACCESS_JWKS_INVALID");
    }
    cachedJwks = value;
    cachedJwksFor = teamDomain;
    cachedJwksAt = Date.now();
    return value;
  })();

  refreshesInFlight.set(teamDomain, refreshPromise);
  try {
    return await refreshPromise;
  } finally {
    if (refreshesInFlight.get(teamDomain) === refreshPromise) {
      refreshesInFlight.delete(teamDomain);
    }
  }
}

/**
 * Authenticate a request using Cloudflare Access's signed assertion header.
 * The team issuer is configured out-of-band; JWT claims never select a key URL.
 */
export async function authenticateCloudflareAccess(request, env, fetchImpl = fetch) {
  const token = request?.headers?.get?.("cf-access-jwt-assertion");
  if (!token) return { success: false, status: 401, error: "ACCESS_TOKEN_REQUIRED" };

  const teamDomain = configuredTeamDomain(env?.TEAM_DOMAIN);
  const trustedFetch = typeof env?.ACCESS_JWKS_FETCH === "function" ? env.ACCESS_JWKS_FETCH : fetchImpl;
  const audience = typeof env?.POLICY_AUD === "string" ? env.POLICY_AUD.trim() : "";
  if (!teamDomain || !audience) {
    return { success: false, status: 503, error: "ACCESS_IDENTITY_NOT_CONFIGURED" };
  }

  try {
    let jwks = await loadAccessJwks(teamDomain, trustedFetch);
    let verified;
    try {
      verified = await verifyOidcJwt(token, {
        issuer: teamDomain, audience, jwks
      });
    } catch (error) {
      if (error?.message !== "SIGNING_KEY_NOT_FOUND") throw error;
      jwks = await loadAccessJwks(teamDomain, trustedFetch, true);
      verified = await verifyOidcJwt(token, {
        issuer: teamDomain, audience, jwks
      });
    }
    return { success: true, identity: verified.identity };
  } catch {
    return { success: false, status: 401, error: "ACCESS_TOKEN_INVALID" };
  }
}
