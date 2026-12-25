// Fails if firebase.json enables products that require the Blaze plan.
import { readFileSync } from 'node:fs';
const cfg = JSON.parse(readFileSync(new URL('../firebase.json', import.meta.url), 'utf8'));
const banned = ['functions', 'storage', 'apphosting', 'extensions'];
const hit = banned.filter((k) => k in cfg);
if (hit.length) {
  console.error(`Spark guard: firebase.json contains Blaze-only keys: ${hit.join(', ')}`);
  process.exit(1);
}
console.log('Spark guard OK');
