import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // A stray lockfile in the user home directory otherwise makes Next infer
  // the wrong workspace root.
  turbopack: {
    root: process.cwd(),
  },
};

export default nextConfig;
