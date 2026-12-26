export function createClient(url, key, options) {
  return globalThis.__createClient(url, key, options);
}
