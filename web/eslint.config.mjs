import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
  {
    // TODO: fix the underlying patterns and re-promote these to errors.
    // - react-hooks/static-components: extract inline component definitions
    //   (e.g. OrderTable in app/(dashboard)/orders/page.tsx) to module scope.
    // - react-hooks/set-state-in-effect: refactor localStorage hydration in
    //   contexts/cart-context.tsx to a SSR-safe lazy initialiser or a
    //   client-only sync function.
    rules: {
      "react-hooks/static-components": "warn",
      "react-hooks/set-state-in-effect": "warn",
      // Triggered by manual useCallback deps that React Compiler can't preserve.
      // Pre-existing in components/marketplace/OrderChat.tsx — refactor to let
      // the compiler infer deps, then promote back to error.
      "react-hooks/preserve-manual-memoization": "warn",
    },
  },
]);

export default eslintConfig;
