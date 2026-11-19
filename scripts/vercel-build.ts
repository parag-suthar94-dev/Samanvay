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
    console.log(`[vercel-build] Set prisma/schema.prisma provider -> "${target}"`);
  }
}

function run(cmd: string, env: NodeJS.ProcessEnv) {
  console.log(`[vercel-build] Running: ${cmd}`);
  execSync(cmd, { stdio: "inherit", env });
}

function main() {
  const directUrl =
    process.env.DATABASE_URL_UNPOOLED ||
    process.env.POSTGRES_URL_NON_POOLING ||
    process.env.DATABASE_URL ||
    process.env.POSTGRES_PRISMA_URL ||
    process.env.POSTGRES_URL ||
    "";

  const runtimeUrl =
    process.env.DATABASE_URL_POOLED ||
    process.env.POSTGRES_PRISMA_URL ||
    process.env.POSTGRES_URL ||
    process.env.DATABASE_URL ||
    "";

  const isPostgresUrl =
    /^(postgres|postgresql|prisma\+postgres):\/\//i.test(directUrl) ||
    /^(postgres|postgresql|prisma\+postgres):\/\//i.test(runtimeUrl);

  const isVercelCloud =
    Boolean(process.env.VERCEL) && !directUrl.startsWith("file:");

  if (isPostgresUrl || isVercelCloud) {
    setSchemaProvider("postgresql");
    const migrationEnv: NodeJS.ProcessEnv = {
      ...process.env,
      DATABASE_URL: isPostgresUrl
        ? directUrl || runtimeUrl
        : "postgresql://placeholder:placeholder@localhost:5432/samanvay",
    };
    run("npx prisma generate", migrationEnv);

    if (isPostgresUrl) {
      run("npx prisma db push --skip-generate --accept-data-loss", migrationEnv);
    } else {
      console.warn(
        "[vercel-build] No PostgreSQL connection string detected yet; skipping prisma db push."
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
