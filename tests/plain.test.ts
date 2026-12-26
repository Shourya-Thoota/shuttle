import { describe, expect, it } from "vitest";
import { encoded, literal, plainText } from "../scripts/plain.mjs";

const base64 = (text: string) => Buffer.from(text, "latin1").toString("base64");
/** Run the JavaScript that the build writes for a text. */
const value = (code: string) => new Function("base64Of", "return " + code)((x: string) => btoa(x));

describe("plain text for the stores", () => {
  const cookie = '{"necessary":true,"marketing":false}';
  it("keeps the exact value of a base64 argument", () => {
    for (const text of [base64(cookie), "base64:" + base64(cookie), "/_fa_" + base64("cache_is_blocking_ads") + "$/", base64(base64("dailyImageData")), "a~b\"c\\d\n", ""]) {
      expect(value(literal(text))).toBe(text);
      expect(encoded(literal(text))).toEqual([]);
    }
  });
  it("writes a decoded call as its text", () => {
    const code = 'x.html(window.atob("' + base64('<div class="a">Failed</div>') + '"))';
    expect(value(literal(code))).toBe('x.html("<div class=\\"a\\">Failed</div>")');
  });
  it("keeps the word out that another filter of the site removes", () => {
    expect(literal('atob("' + base64('<div class="text-danger h5">Failed</div>') + '")')).not.toContain("text-danger");
  });
  it("leaves other text alone", () => {
    for (const text of ["XMLHttpRequest", "document.querySelectorAll", "/^[a-zA-Z0-9]{20,}$/", "atob"]) expect(literal(text)).toBe(JSON.stringify(text));
    expect(plainText("c2hvcnQ=")).toBe(null);
  });
  it("finds encoded text in a file", () => {
    expect(encoded('atob("' + base64(cookie) + '")')).toEqual([base64(cookie)]);
  });
});
