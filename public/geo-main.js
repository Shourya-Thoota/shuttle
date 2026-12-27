// First script at document_start. Bind a private event name before page scripts run.
(() => {
  const geo = navigator.geolocation;
  if (!geo || !window.isSecureContext) return;
  const nativeGet = geo.getCurrentPosition.bind(geo),
    nativeWatch = geo.watchPosition.bind(geo),
    clear = geo.clearWatch.bind(geo);
  const permission = navigator.permissions?.query?.bind(navigator.permissions);
  let cached;
  const expired = () => !locationFor[mode] || !(Date.now() < expires);
  const requests = new Map();
  let seq = 0,
    mode = "pending",
    expires = 0,
    expiry;
  const locationFor = Object.create(null);
  function stop(item) {
    item.version++;
    if (item.native !== undefined) clear(item.native);
    if (item.permission) item.permission.onchange = null;
    item.native = item.permission = undefined;
    clearTimeout(item.timer);
  }
  function deliver(item, success, value) {
    if (!item.watch) {
      stop(item);
      requests.delete(item.id);
    }
    if (success) item.ok(value);
    else item.bad?.(value);
  }
  function error(item, code, message) {
    deliver(item, false, {
      code,
      message,
      PERMISSION_DENIED: 1,
      POSITION_UNAVAILABLE: 2,
      TIMEOUT: 3,
    });
  }
  function run(item) {
    stop(item);
    const v = item.version,
      valid = () => v === item.version;
    if (mode === "pending") return;
    if (mode === "off") {
      const cb = (ok) => (value) => {
        if (valid() && mode === "off") deliver(item, ok, value);
      };
      if (item.watch) item.native = nativeWatch(cb(true), cb(false), item.opts);
      else nativeGet(cb(true), cb(false), item.opts);
      return;
    }
    item.timer = setTimeout(async () => {
      if (!valid()) return;
      if (expired())
        return error(item, 2, "Waiting for a verified VPN location.");
      let perm;
      try {
        perm = await permission({ name: "geolocation" });
      } catch {
        if (valid()) error(item, 1, "Location permission unavailable.");
        return;
      }
      if (!valid()) return;
      if (item.watch || perm.state === "prompt") {
        item.permission = perm;
        perm.onchange = () => {
          if (valid()) run(item);
        };
      }
      if (expired()) return error(item, 2, "VPN location expired.");
      if (perm.state === "prompt" && !item.asked) {
        // Only a native request can trigger Chrome's origin permission UI.
        // Discard BOTH payloads. Re-query permission even after native timeout.
        item.asked = true;
        const resume = () => { if (valid()) run(item); };
        try { nativeGet(resume, resume, { maximumAge: 0, timeout: 3000 }); }
        catch { if (valid()) error(item, 1, "Check Location in site settings."); }
        return;
      }
      if (perm.state !== "granted") {
        cached = undefined;
        return error(item, 1, "Allow Location in the browser’s site settings to use Geo Spoof.");
      }
      if (cached && item.opts?.maximumAge > 0 &&
          Date.now() - cached.timestamp < item.opts.maximumAge)
        return deliver(item, true, cached);
      if (item.opts?.timeout === 0)
        return error(item, 3, "Location request timed out.");
      const [latitude, longitude] = locationFor[mode];
      const coords = {
        latitude,
        longitude,
        accuracy: 3000,
        altitude: null,
        altitudeAccuracy: null,
        heading: null,
        speed: null,
      };
      Object.defineProperty(coords, "toJSON", { value: () => ({ ...coords }) });
      const timestamp = Date.now();
      Object.freeze(coords);
      cached = Object.freeze({
        coords,
        timestamp,
        toJSON: () => ({ coords: coords.toJSON(), timestamp }),
      });
      deliver(item, true, cached);
    }, 0);
  }
  function request(watch, ok, bad, opts) {
    if (typeof ok !== "function" || (bad != null && typeof bad !== "function"))
      throw TypeError("Invalid geolocation callback");
    const item = { watch, ok, bad, opts, id: ++seq, version: 0 };
    requests.set(seq, item);
    run(item);
    if (watch) return item.id;
  }
  const target = typeof Geolocation !== "undefined" && geo instanceof Geolocation
    ? Geolocation.prototype : geo;
  Object.defineProperties(target, {
    getCurrentPosition: {
      configurable: true,
      value: (...args) => request(false, ...args),
    },
    watchPosition: {
      configurable: true,
      value: (...args) => request(true, ...args),
    },
    clearWatch: {
      configurable: true,
      value: (id) => {
        const it = requests.get(Number(id));
        if (it?.watch) {
          stop(it);
          requests.delete(it.id);
        }
      },
    },
  });
  function update(next, until, changed = false) {
    clearTimeout(expiry);
    expires = until;
    if (locationFor[next])
      expiry = setTimeout(
        () => update("hold", 0),
        Math.max(0, until - Date.now()),
      );
    if (mode === next && !changed) return;
    cached = undefined;
    mode = next;
    for (const item of [...requests.values()]) { item.asked = false; run(item); }
  }
  expiry = setTimeout(() => update("hold", 0), 3000);
  window.addEventListener(
    "shuttle:geo:init",
    (e) => {
      e.stopImmediatePropagation();
      window.addEventListener(
        e.detail,
        (e) => {
          e.stopImmediatePropagation();
          const { state, until,lat,lon } = JSON.parse(e.detail);
          const previous = locationFor[state];
          if(/^[a-z]{2}[0-9]{1,5}$/.test(state)&&Number.isFinite(lat)&&Math.abs(lat)<=90&&Number.isFinite(lon)&&Math.abs(lon)<=180)locationFor[state]=[lat,lon];
          else if(/^[a-z]{2}[0-9]{1,5}$/.test(state))delete locationFor[state];
          const current = locationFor[state];
          update(state, until, previous?.[0] !== current?.[0] || previous?.[1] !== current?.[1]);
        },
        true,
      );
    },
    { once: true, capture: true },
  );
})();
