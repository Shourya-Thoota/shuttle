// Shuttle stand-in for browser fingerprint scripts. It gives a new random value on
// each page, so sites that wait for an answer load, and the answer links nothing.
(() => {
  const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), (x) => x.toString(16).padStart(2, "0")).join("");
  const agent = { get: () => Promise.resolve({ visitorId: id, components: {}, confidence: { score: 0 }, version: "3" }) };
  const v3 = { load: () => Promise.resolve(agent), hashComponents: () => id, componentsToDebugString: () => "" };
  const v2 = function () {};
  v2.prototype.get = function (options, done) { setTimeout(() => (done || options)(id, [])); };
  Object.assign(v2, { get: (options, done) => { setTimeout(() => (done || options)([])); }, getPromise: () => Promise.resolve([]), x64hash128: () => id }, v3);
  window.FingerprintJS = window.FingerprintJS || v3;
  window.Fingerprint2 = window.Fingerprint2 || v2;
})();
