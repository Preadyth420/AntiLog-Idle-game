import { chromium } from "playwright";

const url = process.env.ANTILOG_URL ?? "http://127.0.0.1:5173";
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 820 } });

await page.goto(url, { waitUntil: "networkidle" });
await page.getByText("AntiLog Idle").waitFor();
await page.getByRole("button", { name: "Save", exact: true }).click();
await page.waitForTimeout(1200);

const coinText = await page.locator(".resource-readout strong").innerText();
if (!coinText || coinText === "0") {
  throw new Error(`Expected coins to increase, got "${coinText}"`);
}

await page.reload({ waitUntil: "networkidle" });
await page.getByText("AntiLog Idle").waitFor();

await browser.close();
