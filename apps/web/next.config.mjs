/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,

  // Same-origin proxy to the API, so the httpOnly auth cookie works without CORS.
  async rewrites() {
    const apiUrl = process.env.API_INTERNAL_URL ?? 'http://localhost:4000';

    return [
      { source: '/api/:path*', destination: `${apiUrl}/:path*` },
      // Local photo storage only (STORAGE_DRIVER=local).
      { source: '/uploads/:path*', destination: `${apiUrl}/uploads/:path*` },
    ];
  },
};

export default nextConfig;
