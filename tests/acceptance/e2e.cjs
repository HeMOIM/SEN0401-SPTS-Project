// Browser end-to-end test of the demo pages (real built web app, real API on PostgreSQL, local chain).
// usage: node tests/acceptance/e2e.cjs <web app URL> <demo API URL>   (see README.md here)
// needs puppeteer-core (PUPPETEER_CORE, default: resolve "puppeteer-core") and a Chrome binary (CHROME_PATH)
const path = require("path");
const fs = require("fs");
const puppeteer = require(process.env.PUPPETEER_CORE || "puppeteer-core");
const BASE = process.argv[2], API = process.argv[3] + "/api";
const OUT = (process.env.E2E_OUT || path.join(process.cwd(), "e2e-out")) + "/";
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, ok, detail = "") => { results.push({ check: name, ok: !!ok, detail: String(detail).slice(0, 300) }); console.log((ok ? "PASS " : "FAIL ") + name + (detail ? "  | " + String(detail).slice(0, 160) : "")); };

async function waitText(page, re, ms = 20000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const t = await page.evaluate(() => document.body.innerText);
    if (re.test(t)) return t;
    await sleep(300);
  }
  return null;
}
async function clickText(page, text, sel = "button, [role=button], [role=radio], a, label") {
  return page.evaluate((text, sel) => {
    const el = [...document.querySelectorAll(sel)].find((e) => (e.innerText || "").trim().startsWith(text) && e.offsetParent !== null);
    if (el) { el.click(); return true; } return false;
  }, text, sel);
}
async function overflow(page) {
  return page.evaluate(() => {
    const w = document.documentElement.clientWidth;
    const clipped = (e) => { for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) { const o = getComputedStyle(p).overflowX; if (o !== "visible") { const r = p.getBoundingClientRect(); if (r.right <= w + 1) return true; } } return false; };
    const out = [...document.querySelectorAll("body *")].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.right > w + 1 && !clipped(e); }).slice(0, 5).map((e) => e.tagName + "." + e.className);
    const sw = document.documentElement.scrollWidth;
    return { scroll: sw > w + 1 ? `page scrolls sideways: scrollWidth ${sw} > ${w}` : "", out };
  });
}

(async () => {
  const services = (await (await fetch(API + "/services")).json());
  const list = Array.isArray(services) ? services : services.services;
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH,
    args: ["--no-sandbox"],
  });
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push("pageerror: " + String(e).slice(0, 200)));
  page.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text().slice(0, 200)); });
  page.on("response", (r) => { if (r.status() >= 400) errors.push(`http ${r.status()} ${r.request().method()} ${r.url()}`); });
  await page.setViewport({ width: 1366, height: 900 });

  // 1. Home: every app listed, search filters
  await page.goto(BASE + "/demo/", { waitUntil: "networkidle0" });
  let t = await waitText(page, new RegExp(list[0].name));
  check("Home lists every demo app", t && list.every((s) => t.includes(s.name)), list.map((s) => s.name).join(", "));
  await page.screenshot({ path: OUT + "1_home.png" });
  await sleep(1500);  // let the list finish its first sort before typing
  const search = await page.$('input[placeholder^="Name or category"]');  // fresh handle: the page redraws the box on load
  await search.click();
  await search.type("messaging", { delay: 40 });
  let shown = [];
  for (let k = 0; k < 20; k++) {
    await sleep(300);
    shown = await page.evaluate(() => [...document.querySelectorAll("#home-list li")].filter((li) => li.offsetParent !== null).map((li) => li.innerText.split("\n")[0]));
    if (shown.length >= 1 && shown.length < 4) break;
  }
  const status = await page.evaluate(() => (document.querySelector("main")?.innerText.match(/\d+ of \d+ apps? match(es)? “[^”]*”/) || [""])[0]);
  const typed = await page.evaluate(() => document.querySelector('input[placeholder^="Name or category"]')?.value);
  check("Home search 'messaging' narrows the list", shown.length >= 1 && shown.length < list.length, shown.join(" | ") + " / " + status + " / typed: " + typed);

  // 2. Service page: timeline with categories
  await page.goto(BASE + "/demo/service/chatterbox", { waitUntil: "networkidle0" });
  t = await waitText(page, /v\d/);
  check("Service page shows the version timeline", t && /v[0-9]+/.test(t), (t || "").slice(0, 160).replace(/\n/g, " "));
  await page.screenshot({ path: OUT + "2_service.png" });

  // 3. Ask the nominal question (S1) and the absent one (S8)
  const ask = async (q) => {
    await page.goto(BASE + "/demo/service/chatterbox", { waitUntil: "networkidle0" });
    const inp = await page.waitForSelector('input[placeholder^="What changed about my location"]', { timeout: 15000 });
    await inp.click(); await inp.type(q);
    const t0 = Date.now();
    await page.keyboard.press("Enter");
    const txt = await waitText(page, /No supported change found|\[v\d+-c\d+\]|v\d+ · c\d+|Changes|change/i, 20000);
    await sleep(1500);
    return { txt: await page.evaluate(() => document.body.innerText), ms: Date.now() - t0, url: page.url() };
  };
  let a = await ask("What changed about my location data?");
  await page.screenshot({ path: OUT + "3_answer_location.png" });
  check("S1 in the browser: location question gives a cited answer", /\/answer/.test(a.url) && !/No supported change found/.test(a.txt) && /location/i.test(a.txt), a.url + " " + a.txt.slice(0, 200).replace(/\n/g, " "));
  check("S1 in the browser: answer shown within 5 s", a.ms < 5000, a.ms + " ms");
  check("Answer page says it is not legal advice", /not legal advice/i.test(a.txt));
  a = await ask("What changed about access to my contacts?");
  await page.screenshot({ path: OUT + "4_answer_contacts.png" });
  check("S8 in the browser: contacts question gives no change (UI: No change found for this question)", /No change found for this question|No supported change found/.test(a.txt), a.txt.slice(0, 160).replace(/\n/g, " "));

  // 4. Verify: Match with the tracked copy, Mismatch with one edited character (S5)
  const vs = await (await fetch(API + "/services/chatterbox/versions")).json();
  const vlist = (Array.isArray(vs) ? vs : vs.versions).filter((v) => v.anchorTx);
  const vno = vlist.length ? vlist[vlist.length - 1].versionNo : 1;
  await page.goto(BASE + `/demo/verify?service=chatterbox&version=${vno}`, { waitUntil: "networkidle0" });
  await sleep(1500);
  await clickText(page, "Verify this version", "button");
  t = await waitText(page, /\b(Match|Mismatch|Not anchored)\b\.?\n|Could not reach/, 30000);
  let verdict = await page.evaluate(() => (document.querySelector("#vfy-verdict") || {}).innerText || "");
  await page.screenshot({ path: OUT + "5_verify_match.png" });
  check(`S5 in the browser: tracked copy of ChatterBox v${vno} verifies as Match`, /Match/.test(verdict) && !/Mismatch/.test(verdict), verdict);
  const text = await (await fetch(API + `/services/chatterbox/versions/${vno}/text`)).text();
  const i = Math.floor(text.length / 2);
  const edited = text.slice(0, i) + (text[i] === "X" ? "Y" : "X") + text.slice(i + 1);
  fs.writeFileSync(OUT + "edited.txt", edited);
  await clickText(page, "Upload a file");
  await sleep(600);
  const fileInput = await page.$('input[type="file"]');
  if (fileInput) await fileInput.uploadFile(OUT + "edited.txt");
  await sleep(800);
  await clickText(page, "Verify this version", "button");
  await sleep(500);
  await waitText(page, /Mismatch/, 30000);
  verdict = await page.evaluate(() => (document.querySelector("#vfy-verdict") || {}).innerText || "");
  await page.screenshot({ path: OUT + "6_verify_mismatch.png" });
  check("S5 in the browser: a copy with one edited character gives Mismatch", /Mismatch/.test(verdict), verdict || "no file input: " + !fileInput);

  // 5. Review: operator sign-in with the demo token, queue visible
  await page.goto(BASE + "/demo/review", { waitUntil: "networkidle0" });
  await sleep(1000);
  const tok = await page.$('input[type="password"], input[name*="token" i], input[autocomplete="off"]');
  if (tok) { await tok.click({ clickCount: 3 }); await tok.type("ct_demo_operator_token"); await page.keyboard.press("Enter"); }
  t = await waitText(page, /Sign out|Waiting for review|Publish|Re-crawl|Add app/i, 15000);
  await page.screenshot({ path: OUT + "7_review.png" });
  check("Review: operator signs in with the demo token and sees the queue", !!t, (t || "").slice(0, 200).replace(/\n/g, " "));

  // 6. Phone width: nothing wider than the screen
  await page.setViewport({ width: 375, height: 740, isMobile: true, deviceScaleFactor: 1 });
  for (const route of ["/demo/", "/demo/service/chatterbox", `/demo/verify?service=chatterbox&version=${vno}`, "/demo/review"]) {
    await page.goto(BASE + route, { waitUntil: "networkidle0" });
    await sleep(800);
    const o = await overflow(page);
    await page.screenshot({ path: OUT + "phone_" + route.replace(/[^a-z0-9]+/gi, "_") + ".png" });
    check(`Phone width 375px: page does not scroll sideways on ${route}`, !o.scroll, o.scroll);
    check(`Phone width 375px: no unclipped element past the screen edge on ${route}`, o.out.length === 0, o.out.join(", "));
  }
  await page.screenshot({ path: OUT + "8_phone_service.png" });

  const relevant = errors.filter((e) => !/favicon/i.test(e));
  check("No JavaScript errors in the browser console", relevant.length === 0, relevant.slice(0, 3).join(" || "));
  fs.writeFileSync(OUT + "results.json", JSON.stringify({ results, errors }, null, 1));
  const failed = results.filter((r) => !r.ok).length;
  console.log(`e2e: ${results.length - failed}/${results.length} passed`);
  await browser.close();
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
