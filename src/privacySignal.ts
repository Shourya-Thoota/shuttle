// The page-side half of Global Privacy Control. The header goes out with requests.
try {
  Object.defineProperty(Navigator.prototype, "globalPrivacyControl", { configurable: true, enumerable: true, get: () => true });
} catch {}
