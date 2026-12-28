export default {
  output: "standalone",
  poweredByHeader: false,
  experimental: { cpus: 2 },
  serverExternalPackages: [
    "better-auth",
    "@better-auth/passkey",
    "web-push",
    "nodemailer",
    "react-email",
  ],
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "no-referrer" },
          {
            key: "Content-Security-Policy",
            value:
              "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'; frame-src 'self' blob:",
          },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
        ],
      },
    ];
  },
};
