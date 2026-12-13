import { existsSync } from "node:fs";
import path from "node:path";
import type { NextConfig } from "next";
import { PHASE_PRODUCTION_BUILD } from "next/constants";

const nextConfig = (phase: string): NextConfig => {
  const rootApp = path.join(process.cwd(), "app");
  const sourceApp = path.join(process.cwd(), "src", "app");

  if (phase === PHASE_PRODUCTION_BUILD && existsSync(rootApp) && existsSync(sourceApp)) {
    throw new Error(
      "DNU-FIC build context contains both ./app and ./src/app. Next.js gives ./app precedence and can mask the intended web app. Use a clean build context that omits the root ./app collector directory via .dockerignore, while retaining ./src/app.",
    );
  }

  return {
    reactStrictMode: true,
    output: "standalone",
    images: { unoptimized: true },
  };
};

export default nextConfig;
