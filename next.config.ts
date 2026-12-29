import type { NextConfig } from "next";
import { BASE_PATH } from "./src/lib/base-path";

const nextConfig: NextConfig = {
  basePath: BASE_PATH || undefined,
  // Next blocks dev assets for origins other than localhost; entries match the
  // Origin hostname literally, so "0.0.0.0" does not act as a wildcard. `*.*.*.*`
  // allows any IPv4 LAN address so phones/other machines can load the page.
  allowedDevOrigins: ["127.0.0.1", "*.*.*.*"],
  devIndicators: false,
  // pdf-parse/pdfjs-dist ship Node-only workers and dynamic requires, and
  // mammoth/xlsx are CommonJS packages with dynamic requires; let Node load
  // them instead of bundling them into the extract-file route.
  serverExternalPackages: ["pdf-parse", "pdfjs-dist", "mammoth", "xlsx"],
  async redirects() {
    // With a base path, the deployment's own domain still opens the demo at its root.
    return BASE_PATH ? [{ source: "/", destination: BASE_PATH, basePath: false, permanent: false }] : [];
  },
};

export default nextConfig;
