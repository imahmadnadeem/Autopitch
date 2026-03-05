import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: [
    'puppeteer',
    'puppeteer-core',
    'pg',
    'pg-pool',
    'puppeteer-extra',
    'puppeteer-extra-plugin-stealth'
  ],
};

export default nextConfig;
