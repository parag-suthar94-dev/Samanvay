import fs from "fs";
import path from "path";
import { execSync } from "child_process";

const schemaPath = path.join(process.cwd(), "prisma", "schema.prisma");

function setSchemaProvider(target: "sqlite" | "postgresql") {
  const content = fs.readFileSync(schemaPath, "utf8");
  const updated = content.replace(
    /(datasource\s+db\s*\{[\s\S]*?provider\s*=\s*")[^"]+(")/,
    `$1${target}$2`
  );
  if (updated !== content) {
    fs.writeFileSync(schemaPath, updated, "utf8");
    console.log(`[cloud-build] Set prisma/schema.prisma provider -> "${target}"`);
  }
}

function run(cmd: string, env: NodeJS.ProcessEnv) {
  console.log(`[cloud-build] Running: ${cmd}`);
  execSync(cmd, { stdio: "inherit", env });
}

function main() {
  const directUrl =
    process.env.DATABASE_URL_UNPOOLED ||
    process.env.DIRECT_DATABASE_URL ||
    process.env.POSTGRES_URL_NON_POOLING ||
    process.env.DATABASE_URL ||
    process.env.HYPERDRIVE_URL ||
    process.env.POSTGRES_PRISMA_URL ||
    process.env.POSTGRES_URL ||
    "";

  const runtimeUrl =
    process.env.HYPERDRIVE_URL ||
    process.env.DATABASE_URL_POOLED ||
    process.env.POSTGRES_PRISMA_URL ||
    process.env.POSTGRES_URL ||
    process.env.DATABASE_URL ||
    "";

  const explicitProvider = (process.env.PRISMA_PROVIDER || "").trim().toLowerCase();

  const isPostgresUrl =
    /^(postgres|postgresql|prisma\+postgres):\/\//i.test(directUrl) ||
    /^(postgres|postgresql|prisma\+postgres):\/\//i.test(runtimeUrl);

  const isManagedCloudBuild =
    Boolean(
      process.env.VERCEL ||
        process.env.CF_PAGES ||
        process.env.WORKERS_CI ||
        process.env.CLOUDFLARE_ACCOUNT_ID ||
        process.env.NETLIFY ||
        process.env.RENDER ||
        process.env.RAILWAY_ENVIRONMENT ||
        process.env.FLY_APP_NAME ||
        process.env.DOCKER_BUILD
    ) &&
    !directUrl.startsWith("file:") &&
    explicitProvider !== "sqlite";

  if (explicitProvider === "postgresql" || isPostgresUrl || isManagedCloudBuild) {
    setSchemaProvider("postgresql");
    const migrationEnv: NodeJS.ProcessEnv = {
      ...process.env,
      DATABASE_URL: isPostgresUrl
        ? directUrl || runtimeUrl
        : "postgresql://placeholder:placeholder@localhost:5432/samanvay",
    };
    run("npx prisma generate", migrationEnv);

    if (isPostgresUrl && process.env.SKIP_BUILD_DB_PUSH !== "1") {
      run("npx prisma db push --skip-generate --accept-data-loss", migrationEnv);
    } else {
      console.log(
        "[cloud-build] Skipping prisma db push during build (runs automatically at container startup or when live PostgreSQL URL is supplied)."
      );
    }

    const buildEnv: NodeJS.ProcessEnv = {
      ...process.env,
      DATABASE_URL: isPostgresUrl
        ? runtimeUrl || directUrl
        : migrationEnv.DATABASE_URL,
    };
    run("npx next build", buildEnv);
  } else {
    setSchemaProvider("sqlite");
    run("npx prisma generate", process.env);
    run("npx next build", process.env);
  }
}

main();
