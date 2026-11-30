import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "in.sareeshub.app",
  appName: "Sarees Hub",
  webDir: "dist-app",
  // When running on a real device, point to your deployed Vercel URL
  // so the app gets live data. Remove this line to use a fully offline build.
  server: {
    url: "https://sareeshub.in",
    cleartext: false,
  },
  android: {
    buildOptions: {
      keystorePath: undefined,
      keystoreAlias: undefined,
    },
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 2000,
      backgroundColor: "#fdf6ec",
      showSpinner: false,
    },
  },
};

export default config;
