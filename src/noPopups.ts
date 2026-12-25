// Runs only on sites where the user blocks every pop-up. The page gets the answer it
// would get from any browser that refuses a pop-up. Real link clicks still work.
window.open = new Proxy(window.open, {
  apply(target, self, args) {
    // "_self", "_top" and "_parent" change the current page, so they are not pop-ups.
    return /^_(?:self|top|parent)$/i.test(String(args[1] ?? "")) ? Reflect.apply(target, self, args) : null;
  },
});
HTMLAnchorElement.prototype.click = new Proxy(HTMLAnchorElement.prototype.click, {
  apply(target, self: HTMLAnchorElement, args) {
    if (self.target && !/^_(?:self|top|parent)$/i.test(self.target)) return;
    return Reflect.apply(target, self, args);
  },
});
window.addEventListener("click", (e) => {
  const link = e.composedPath().find((x) => x instanceof HTMLAnchorElement);
  if (!e.isTrusted && link?.target && !/^_(?:self|top|parent)$/i.test(link.target)) e.preventDefault();
}, true);
