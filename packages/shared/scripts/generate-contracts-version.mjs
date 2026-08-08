import { readFile, writeFile } from 'node:fs/promises';

const lockUrl = new URL('../../../contracts-lock.txt', import.meta.url);
const outputUrl = new URL(
  '../src/generated/contracts-version.ts',
  import.meta.url,
);
const version = (await readFile(lockUrl, 'utf8')).trim();

if (!/^[0-9a-f]{7,40}$/u.test(version)) {
  throw new Error('contracts-lock.txt must contain one Git commit SHA');
}

const generated = `// Generated from the repository-root contracts-lock.txt by scripts/generate-contracts-version.mjs.
// Do not edit this value by hand.
export const PINNED_CONTRACTS_VERSION = '${version}' as const;
`;

await writeFile(outputUrl, generated, 'utf8');
