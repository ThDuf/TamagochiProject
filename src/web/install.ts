// Lets the page be installed as an app and work offline, when it is hosted on its own.
// Inside Claude neither is possible.
export function makeInstallable(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator) || !location.protocol.startsWith('http')) return;
  if (window.top !== window) return;
  for (const [rel, href] of [['manifest', 'manifest.webmanifest'], ['apple-touch-icon', 'icon-180.png']] as const) {
    document.head.append(Object.assign(document.createElement('link'), { rel, href }));
  }
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
