// First script at document_start. Bind a private event name before page scripts run.
(() => {
  const geo = navigator.geolocation;
  if (!geo || !window.isSecureContext) return;
  const nativeGet = geo.getCurrentPosition.bind(geo),
    nativeWatch = geo.watchPosition.bind(geo),
    clear = geo.clearWatch.bind(geo);
  const permission = navigator.permissions.query.bind(navigator.permissions);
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
      if (!locationFor[mode] || Date.now() >= expires)
        return error(item, 2, "Waiting for a verified VPN location.");
      let perm;
      try {
        perm = await permission({ name: "geolocation" });
      } catch {
        if (valid()) error(item, 1, "Location permission unavailable.");
        return;
      }
      if (!valid()) return;
      if (item.watch) {
        item.permission = perm;
        perm.onchange = () => {
          if (valid()) run(item);
        };
      }
      // A native permission prompt would also start a real position lookup.
      if (perm.state !== "granted")
        return error(
          item,
          1,
          "Allow Location in the browser’s site settings to use Geo Spoof.",
        );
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
      deliver(item, true, {
        coords,
        timestamp,
        toJSON: () => ({ coords: coords.toJSON(), timestamp }),
      });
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
  Object.defineProperties(geo, {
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
  function update(next, until) {
    clearTimeout(expiry);
    expires = until;
    if (locationFor[next])
      expiry = setTimeout(
        () => update("hold", 0),
        Math.max(0, until - Date.now()),
      );
    if (mode === next) return;
    mode = next;
    for (const item of [...requests.values()]) run(item);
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
          if(/^[a-z]{2}[0-9]{1,5}$/.test(state)&&Number.isFinite(lat)&&Math.abs(lat)<=90&&Number.isFinite(lon)&&Math.abs(lon)<=180)locationFor[state]=[lat,lon];
          else if(/^[a-z]{2}[0-9]{1,5}$/.test(state))delete locationFor[state];
          update(state, until);
        },
        true,
      );
    },
    { once: true, capture: true },
  );
})();
