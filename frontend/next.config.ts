import type { NextConfig } from "next";

const baseSecurityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
];

// Empêche d'intégrer les pages (connexion, tableau de bord) dans une iframe d'un autre site.
const noFramingHeaders = [{ key: "X-Frame-Options", value: "SAMEORIGIN" }];

// Visionneuse intégrable (/embed/...) : page publique en lecture seule, autorisée dans n'importe quelle iframe.
// Quand deux règles posent la même clé, la dernière l'emporte : X-Frame-Options ne doit donc
// jamais être posé sur /embed, d'où l'exclusion dans la règle générale.
const embedHeaders = [{ key: "Content-Security-Policy", value: "frame-ancestors *" }];

// Espaces privés : jamais dans les résultats de recherche, même si un lien circule (WhatsApp, e-mail).
// Un en-tête plutôt qu'un Disallow dans robots.txt : le moteur doit pouvoir lire la consigne.
const noIndexHeaders = [{ key: "X-Robots-Tag", value: "noindex, nofollow" }];

/**
 * Anciennes adresses → adresses actuelles, en 308 (permanent) avant tout rendu.
 * Un redirect() dans une page répond 200 + rafraîchissement HTML (le layout racine diffuse
 * déjà la page sous Suspense) : les moteurs n'y voient pas une vraie redirection.
 */
const legacyRedirects = [
  { source: "/evenements", destination: "/marketplace/evenements" },
  { source: "/evenements/:slug", destination: "/marketplace/evenements/:slug" },
  { source: "/films", destination: "/marketplace/films" },
  { source: "/films/:slug", destination: "/marketplace/films/:slug" },
  { source: "/pricing", destination: "/tarifs" },
  { source: "/modeles-3d", destination: "/plans-3d" },
  { source: "/editeur", destination: "/plans-3d" },
  { source: "/marketplace/activite", destination: "/activite" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async redirects() {
    return legacyRedirects.map((rule) => ({ ...rule, permanent: true }));
  },
  async headers() {
    return [
      { source: "/:path*", headers: baseSecurityHeaders },
      { source: "/:path((?!embed(?:/|$)).*)", headers: noFramingHeaders },
      { source: "/embed/:path*", headers: embedHeaders },
      { source: "/dashboard/:path*", headers: noIndexHeaders },
      { source: "/dashboard", headers: noIndexHeaders },
      { source: "/rsvp/:path*", headers: noIndexHeaders },
      { source: "/editeur-3d", headers: noIndexHeaders },
    ];
  },
  images: {
    formats: ["image/avif", "image/webp"],
    remotePatterns: [
      {
        protocol: "https",
        hostname: "images.unsplash.com",
        pathname: "/**",
      },
      {
        protocol: "https",
        hostname: "res.cloudinary.com",
        pathname: "/**",
      },
      {
        protocol: "https",
        hostname: "i.pinimg.com",
        pathname: "/**",
      },
    ],
  },
};

export default nextConfig;
