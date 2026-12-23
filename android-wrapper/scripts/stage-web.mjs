import { copyFile, mkdir, access } from 'node:fs/promises';
import { resolve } from 'node:path';

const root = resolve(process.cwd(), '..');
const source = resolve(root, 'index.html');
const outputDir = resolve(process.cwd(), 'www');
const output = resolve(outputDir, 'index.html');

try {
  await access(source);
} catch {
  console.error('SIPONTREN web entrypoint not found at repository root: index.html');
  process.exit(1);
}

await mkdir(outputDir, { recursive: true });
await copyFile(source, output);
console.log('Staged SIPONTREN index.html for Capacitor.');
