// @ts-check
// Astro config for the Capacitor Android app build.
// Output: static site in dist-app/ — Capacitor loads this from the device.
// Live data comes from Supabase JS (client-side), same as the web version.
import { defineConfig, envField } from "astro/config";
import react from "@astrojs/react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  site: process.env.PUBLIC_SITE_URL || "https://sareeshub.in",
  // Static output — no server needed; Capacitor bundles the files
  output: "static",
  outDir: "dist-app",
  integrations: [react()],
  trailingSlash: "never",
  devToolbar: { enabled: false },
  build: { inlineStylesheets: "auto", format: "file" },
  vite: {
    plugins: [tailwindcss()],
    build: { chunkSizeWarningLimit: 1200 },
    // Required for Capacitor: allow relative asset paths
    base: "./",
  },
  env: {
    schema: {
      PUBLIC_SUPABASE_URL: envField.string({ context: "client", access: "public" }),
      PUBLIC_SUPABASE_ANON_KEY: envField.string({ context: "client", access: "public" }),
      PUBLIC_SITE_URL: envField.string({ context: "client", access: "public", default: "https://sareeshub.in" }),
      PUBLIC_CONTACT_EMAIL: envField.string({ context: "client", access: "public", default: "support@sareeshub.in" }),
      PUBLIC_CONTACT_PHONE: envField.string({ context: "client", access: "public", default: "" }),
      PUBLIC_BUSINESS_NAME: envField.string({ context: "client", access: "public", default: "Sarees Hub" }),
      PUBLIC_BUSINESS_ADDRESS: envField.string({ context: "client", access: "public", default: "India" }),
      PUBLIC_MAP_STYLE: envField.string({
        context: "client",
        access: "public",
        default: "https://api.maptiler.com/maps/streets-v2/style.json?key=rPEHrhr5l2lkaDq3jpvH",
      }),
      PUBLIC_GEOCODER_URL: envField.string({ context: "client", access: "public", default: "https://photon.komoot.io" }),
    },
  },
});
