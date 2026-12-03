const nextConfig = {
  output: 'standalone' as const,
  serverExternalPackages: [],
  // Pages and API responses must never be stored by a proxy cache (aaPanel/Nginx, CDN):
  // stale copies break login redirects, tracking and unsubscribe pages.
  async headers() {
    return [
      {
        source: '/((?!_next/static|_next/image).*)',
        headers: [{ key: 'Cache-Control', value: 'private, no-store, max-age=0' }],
      },
    ];
  },
};

export default nextConfig;
