import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // The packer reads the text of the scriptlets, so nothing may rewrite these files.
    server: { deps: { external: [/\/ublock\//] } },
  },
});
