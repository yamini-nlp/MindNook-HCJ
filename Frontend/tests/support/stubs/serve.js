export function serve(handler) {
  globalThis.__served = handler;
}
