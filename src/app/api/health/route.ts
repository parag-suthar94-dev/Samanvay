import { NextResponse } from "next/server";

export async function GET() {
  const platform =
    process.env.CF_PAGES || process.env.WORKERS_CI
      ? "cloudflare"
      : process.env.VERCEL
        ? "vercel"
        : process.env.RAILWAY_ENVIRONMENT
          ? "railway"
          : process.env.RENDER
            ? "render"
            : process.env.FLY_APP_NAME
              ? "fly"
              : "node";

  return NextResponse.json(
    {
      ok: true,
      service: "samanvay-unified-operations-portal",
      platform,
      timestamp: new Date().toISOString(),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
