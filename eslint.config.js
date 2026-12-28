import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["node_modules/**", ".feedbacks/**", ".drift/**", "dist/**", "spike/**"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["src/**/preload.js"],
    languageOptions: { sourceType: "commonjs" },
    rules: { "@typescript-eslint/no-require-imports": "off" },
  },
  {
    files: ["test/**/*.cjs"],
    languageOptions: {
      sourceType: "commonjs",
      globals: { require: "readonly", module: "readonly", exports: "readonly", __dirname: "readonly" },
    },
    rules: { "@typescript-eslint/no-require-imports": "off" },
  },
  {
    files: ["src/shell/shell.js", "src/splash/splash.js", "src/sdk/sdk.js"],
    languageOptions: {
      globals: {
        document: "readonly",
        window: "readonly",
        location: "readonly",
        URLSearchParams: "readonly",
        MessageChannel: "readonly",
        setTimeout: "readonly",
        clearTimeout: "readonly",
        DOMException: "readonly",
        Document: "readonly",
        HTMLIFrameElement: "readonly",
      },
    },
  },
  {
    files: ["src/player/*.js", "src/web/*.js"],
    languageOptions: {
      globals: {
        window: "readonly",
        document: "readonly",
        location: "readonly",
        navigator: "readonly",
        caches: "readonly",
        self: "readonly",
        fetch: "readonly",
        Response: "readonly",
        Request: "readonly",
        Headers: "readonly",
        URL: "readonly",
        URLSearchParams: "readonly",
        TextDecoder: "readonly",
        TextEncoder: "readonly",
        crypto: "readonly",
        btoa: "readonly",
        Blob: "readonly",
        DecompressionStream: "readonly",
        MessageChannel: "readonly",
        setTimeout: "readonly",
        clearTimeout: "readonly",
        DOMException: "readonly",
        Document: "readonly",
        HTMLIFrameElement: "readonly",
      },
    },
  },
  {
    files: ["src/server/site.js"],
    languageOptions: {
      globals: {
        document: "readonly",
        window: "readonly",
        navigator: "readonly",
        fetch: "readonly",
        confirm: "readonly",
      },
    },
  },
  {
    files: ["scripts/**/*.mjs"],
    languageOptions: {
      globals: {
        Buffer: "readonly",
        process: "readonly",
        console: "readonly",
      },
    },
  },
  {
    files: ["app-contract/fixture/*.js"],
    languageOptions: {
      globals: {
        window: "readonly",
        document: "readonly",
        navigator: "readonly",
        fetch: "readonly",
        Worker: "readonly",
        Blob: "readonly",
        URL: "readonly",
        RTCPeerConnection: "readonly",
        setTimeout: "readonly",
      },
    },
  },
  {
    files: ["**/*.test.ts"],
    rules: { "@typescript-eslint/no-explicit-any": "off" },
  }
);
