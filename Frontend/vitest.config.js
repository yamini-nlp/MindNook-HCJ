const path = require('path');
const { defineConfig } = require('vitest/config');

const stubs = path.join(__dirname, 'tests', 'support', 'stubs').replace(/\\/g, '/');

const denoImports = {
  name: 'deno-url-imports',
  enforce: 'pre',
  transform(code, id) {
    if (!id.includes('/supabase/functions/')) return null;
    return code
      .replace(/["']https:\/\/deno\.land\/[^"']*\/server\.ts["']/g, `"${stubs}/serve.js"`)
      .replace(/["']https:\/\/esm\.sh\/@supabase\/supabase-js[^"']*["']/g, `"${stubs}/supabase.js"`);
  },
};

module.exports = defineConfig({
  plugins: [denoImports],
  server: {
    fs: { allow: [path.join(__dirname, '..')] },
  },
  test: {
    environment: 'node',
    server: { deps: { inline: [/supabase\/functions/] } },
    globals: true,
    setupFiles: ['./tests/support/setup.js'],
    include: ['tests/**/*.test.js'],
  },
});
