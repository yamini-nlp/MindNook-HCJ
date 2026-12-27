const fs = require('fs');
const path = require('path');

const source = path.join(__dirname, '..', 'supabase', 'functions', '_shared', 'crisis_phrases.json');

function render() {
  const data = JSON.parse(fs.readFileSync(source, 'utf8'));
  return 'window.MindNookCrisisData = ' + JSON.stringify(data, null, 2) + ';\n';
}

if (require.main === module) {
  if (fs.existsSync(source)) {
    fs.writeFileSync(path.join(__dirname, 'crisis_phrases.js'), render());
    console.log('crisis_phrases.js generated successfully.');
  } else {
    console.log('Crisis phrase source not found, keeping the committed crisis_phrases.js.');
  }
}

module.exports = { render };
