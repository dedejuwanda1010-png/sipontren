'use strict';
const fs = require('node:fs');
const assert = require('node:assert/strict');

for (const [source, hosted] of [
  ['wali-online.html', 'hosting/wali-online.html'],
  ['guru-online.html', 'hosting/guru-online.html']
]) {
  assert.equal(
    fs.readFileSync(hosted, 'utf8'),
    fs.readFileSync(source, 'utf8'),
    hosted + ' must match its reviewed source file'
  );
}
console.log('Hosting portal copies match reviewed source files.');
