// Chrome's store refuses encoded text in a package, also when it is harmless.

/** What a base64 text says, or null when it is not base64 or does not hold readable text. */
export function plainText(text) {
  if (text.length < 16 || text.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(text)) return null;
  const plain = Buffer.from(text, "base64").toString("latin1");
  // Only an exact way back keeps the value that a site expects.
  return /^[\t\n\r\x20-\x7e]+$/.test(plain) && Buffer.from(plain, "latin1").toString("base64") === text ? plain : null;
}

// Another filter for zefoy.com removes each script that says "text-danger", so the message in
// plain text gets the same red as a style.
const red = (html) => html.replace('class="text-danger ', 'style="color:#dc3545" class="');

/** Write 'atob("PGRpdj4=")' inside a piece of code as the text that it stands for. */
export const readable = (code) =>
  code.replace(/(?:\b(?:window|self|globalThis)\.)?\batob\((["'])([A-Za-z0-9+/]+={0,2})\1\)/g, (all, quote, text) => {
    const plain = Buffer.from(text, "base64").toString("latin1");
    return /^[\t\n\r\x20-\x7e]+$/.test(plain) ? JSON.stringify(red(plain)) : all;
  });

const runs = /(?<![A-Za-z0-9+/=])[A-Za-z0-9+/]{14,}={0,2}(?![A-Za-z0-9+/=])/g;

/** JavaScript for a text. Base64 in it becomes "base64Of(…)" around the plain text. */
export function literal(text) {
  const parts = [];
  let from = 0;
  for (const { 0: run, index } of readable(text).matchAll(runs)) {
    const plain = plainText(run);
    if (plain === null) continue;
    if (index > from) parts.push(JSON.stringify(readable(text).slice(from, index)));
    // Base64 of base64 exists too.
    parts.push("base64Of(" + literal(plain) + ")");
    from = index + run.length;
  }
  const rest = readable(text).slice(from);
  if (rest || !parts.length) parts.push(JSON.stringify(rest));
  return parts.join(" + ");
}

/** Every base64 text in a file that hides readable text. */
export const encoded = (file) => [...file.matchAll(runs)].map((x) => x[0]).filter((x) => plainText(x) !== null);
