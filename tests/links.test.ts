import {expect,it} from "vitest";
import {cleanLink} from "../src/links";
import {change,migrate} from "../src/state";
const target = "https://store.test/p?id=1&id=2&q=a%20b&utm_medium=email#size";
const direct = "https://store.test/p?id=1&id=2&q=a%20b#size";
it("unwraps nested known destinations and preserves query encoding",()=>{
  const fb="https://l.facebook.com/l.php?u="+encodeURIComponent(target);
  expect(cleanLink("https://www.google.com/url?q="+encodeURIComponent(fb))).toBe(direct);
});
it.each(["https://example.com/?url="+encodeURIComponent(target),"https://google.com.evil.test/url?q=https://bad.test","https://a.test/?utm_a=b&X-Amz-Signature=x","mailto:test@test.com?utm_a=a","https://www.google.com/url?q=javascript:alert(1)","https://bit.ly/opaque","https://a.test/?bad%=1&utm_medium=x","#foo?utm_id=1"])("preserves %s",url=>expect(cleanLink(url,"https://page.test")).toBe(url));
it("handles relative links and site-specific identifiers",()=>{
  expect(cleanLink("../shop?fbclid=1&si=b#buy","https://a.test")).toBe("../shop?si=b#buy");
  expect(cleanLink("https://youtu.be/video?si=x&t=20")).toBe("https://youtu.be/video?t=20");
});
it("does not turn a double slash path into an external host",()=>{
  expect(cleanLink("?utm_id=1","https://shop.test//other.test")).toBe("https://shop.test//other.test");
});
it("upgrades existing installs and respects opt-out",()=>{
  expect(migrate({analysis:false}).linkCleaner).toBe(true);
  expect(change(migrate(),{kind:"linkCleaner",value:false}).linkCleaner).toBe(false);
});
