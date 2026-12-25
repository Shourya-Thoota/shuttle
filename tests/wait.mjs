/** Wait until an async check inside the page says yes.
 *  Playwright's waitForFunction takes the promise itself for a yes, so it never waits. */
export async function waitUntil(page, check, arg, limit = 9000) {
  for (const end = Date.now() + limit; ; await new Promise((r) => setTimeout(r, 50))) {
    const value = await page.evaluate(check, arg);
    if (value) return value;
    if (Date.now() > end) throw Error("Timed out: " + check);
  }
}
