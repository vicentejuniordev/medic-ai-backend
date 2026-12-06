import { rm } from 'node:fs/promises';

// Remove compiled files left behind by renamed/deleted source modules.
await rm(new URL('../dist/', import.meta.url), { recursive: true, force: true });
