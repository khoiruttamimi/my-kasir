import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Let Node resolve ws's optional native modules and fall back to JavaScript when unavailable.
  serverExternalPackages: ['ws'],
};

export default nextConfig;
