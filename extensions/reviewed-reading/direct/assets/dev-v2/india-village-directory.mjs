import { shardRows } from './india-settlement-fallback.mjs';
import manifest from './india-village-shards/manifest.json' with { type: 'json' };

const cache = new Map();

export function villageRows(alias) {
  return shardRows(alias, 'india-village-shards', manifest, cache, 2 * 1024 * 1024);
}
