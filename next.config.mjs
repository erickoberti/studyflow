import withPWA from "next-pwa";

const isDev = process.env.NODE_ENV === "development";

/** @type {import("next").NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  serverExternalPackages: ["pdfjs-dist"],
  allowedDevOrigins: ["127.0.0.1"],
  outputFileTracingRoot: process.cwd(),
  outputFileTracingIncludes: {
    "/api/editais": [
      "./node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs",
      "./node_modules/pdfjs-dist/{cmaps,standard_fonts,wasm}/**/*",
    ],
  },
  // A agenda passou a fazer parte da Semana.
  async redirects() { return [{ source: "/semana/agenda", destination: "/semana", permanent: false }]; },
  experimental: { serverActions: { bodySizeLimit: "2mb" } },
};

export default withPWA({
  dest: "public",
  disable: isDev,
  register: false,
  skipWaiting: true,
  clientsClaim: true,
  cleanupOutdatedCaches: true,
  reloadOnOnline: false,
  cacheOnFrontEndNav: false,
  cacheStartUrl: false,
  dynamicStartUrl: false,
  additionalManifestEntries: [
    { url: "/offline/dashboard", revision: "phase4-offline-shell-v1" },
    { url: "/offline/registro", revision: "integrated-offline-pages-v1" },
    { url: "/offline/registros", revision: "integrated-offline-pages-v1" },
  ],
  runtimeCaching: [
    { urlPattern: /\/api\//i, handler: "NetworkOnly", method: "GET", options: {} },
    { urlPattern: /\/_next\/data\//i, handler: "NetworkOnly", options: {} },
    { urlPattern: /\/_next\/static\//i, handler: "CacheFirst", options: { cacheName: "studyflow-static-assets", expiration: { maxEntries: 96, maxAgeSeconds: 2592000 }, cacheableResponse: { statuses: [0, 200] } } },
    { urlPattern: /\.(?:png|jpg|jpeg|svg|webp|ico)$/i, handler: "CacheFirst", options: { cacheName: "studyflow-images", expiration: { maxEntries: 48, maxAgeSeconds: 2592000 }, cacheableResponse: { statuses: [0, 200] } } },
    { urlPattern: /\.(?:woff|woff2|ttf|otf)$/i, handler: "CacheFirst", options: { cacheName: "studyflow-fonts", expiration: { maxEntries: 16, maxAgeSeconds: 31536000 }, cacheableResponse: { statuses: [0, 200] } } },
    { urlPattern: /^https?:\/\/[^/]+\/(?:offline|auth)(?:\/.*)?$/i, handler: "NetworkFirst", options: { cacheName: "studyflow-public-pages", networkTimeoutSeconds: 4, expiration: { maxEntries: 20, maxAgeSeconds: 86400 }, cacheableResponse: { statuses: [0, 200] } } },
    { urlPattern: /^https?:\/\/[^/]+\/(?!offline(?:\/|$)|auth(?:\/|$)).*/i, handler: "NetworkOnly", options: { precacheFallback: { fallbackURL: "/offline/dashboard" } } },
  ],
})(nextConfig);
