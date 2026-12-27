const fs = require('fs');
const path = require('path');

const names = ['SUPABASE_URL', 'SUPABASE_ANON_KEY'];
const values = Object.fromEntries(names.map((name) => [name, (process.env[name] || '').trim()]));
const missing = names.filter((name) => !values[name]);

if (missing.length) {
  console.error('Missing environment variables: ' + missing.join(', '));
  process.exit(1);
}

const content = 'window._env = ' + JSON.stringify(values, null, 2) + ';\n';

fs.writeFileSync(path.join(__dirname, 'env.js'), content);
console.log('env.js generated successfully.');