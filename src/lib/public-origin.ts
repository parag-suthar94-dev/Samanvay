import type { NextRequest } from "next/server";

function isInternalHost(host: string): boolean {
  const bare = host.split(":")[0].trim().toLowerCase();
  return bare === "0.0.0.0" || bare === "::" || bare === "[::]";
}

function isLocalLoopback(host: string): boolean {
  const bare = host.split(":")[0].trim().toLowerCase();
  return (
    bare === "localhost" ||
    bare === "127.0.0.1" ||
    isInternalHost(host)
  );
}

/**
 * Resolves the browser-facing public origin across reverse proxies & multi-host runtimes
 * (Cloudflare Workers/Pages/Proxy, Docker/Coolify, Railway, Render, Fly.io, Vercel, local Node).
 */
export function resolvePublicOrigin(req: NextRequest): string {
  const configured = (
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.APP_URL ||
    ""
  ).trim();
  if (configured) {
    try {
      return new URL(configured).origin;
    } catch {
      // Fall through if configured URL is malformed
    }
  }

  const forwardedHost = (req.headers.get("x-forwarded-host") || "")
    .split(",")[0]
    .trim();
  const hostHeader = (req.headers.get("host") || "").split(",")[0].trim();
  const candidateHost = forwardedHost || hostHeader;

  let proto = (req.headers.get("x-forwarded-proto") || "")
    .split(",")[0]
    .trim()
    .toLowerCase();

  if (!proto) {
    const cfVisitor = req.headers.get("cf-visitor");
    if (cfVisitor) {
      try {
        const parsed = JSON.parse(cfVisitor) as { scheme?: string };
        if (parsed.scheme === "https" || parsed.scheme === "http") {
          proto = parsed.scheme;
        }
      } catch {
        // Ignore malformed cf-visitor JSON
      }
    }
  }

  if (candidateHost && !isInternalHost(candidateHost)) {
    if (
      process.env.NODE_ENV === "production" &&
      isLocalLoopback(candidateHost)
    ) {
      // Check platform env vars below before falling back to loopback
    } else {
      const scheme =
        proto ||
        (isLocalLoopback(candidateHost)
          ? req.nextUrl.protocol.replace(":", "") || "http"
          : "https");
      return `${scheme}://${candidateHost}`;
    }
  }

  const platformCandidates = [
    process.env.CF_PAGES_URL,
    process.env.RENDER_EXTERNAL_URL,
    process.env.URL,
    process.env.RAILWAY_PUBLIC_DOMAIN
      ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}`
      : undefined,
    process.env.FLY_APP_NAME
      ? `https://${process.env.FLY_APP_NAME}.fly.dev`
      : undefined,
    process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : undefined,
    process.env.VERCEL_URL
      ? `https://${process.env.VERCEL_URL}`
      : undefined,
  ];

  for (const candidate of platformCandidates) {
    if (!candidate) continue;
    try {
      return new URL(candidate).origin;
    } catch {
      // Ignore invalid candidate
    }
  }

  return req.nextUrl.origin;
}
