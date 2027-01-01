import { readFile } from "node:fs/promises";
import type { Page } from "@playwright/test";
import { PDFDocument, PDFName } from "pdf-lib";
import { expect, test } from "./fixtures";
import { ensureHouseholdLine, prepareSend, setPreferences } from "./helpers";

async function download(page: Page, name: string | RegExp) {
  const file = page.waitForEvent("download");
  await page.getByRole("link", { name }).click();
  return readFile(await (await file).path());
}

test("receives a readable sample, finds it by formatted number and downloads its audit history", async ({ page }) => {
  await ensureHouseholdLine(page);
  await page.goto("/receive");
  await page.getByRole("button", { name: "Receive a sample fax" }).click();
  await expect(page.getByText(/Sample fax received/)).toBeVisible();
  await page.locator(".inbound-fax-list a").first().click();
  const detail = page.url();
  await expect(page.getByText("Email confirmation sent.")).toBeVisible();
  const pdf = await PDFDocument.load(await download(page, /\.pdf$/i));
  expect(pdf.getTitle()).toBe("Family Fax sample");
  expect(pdf.getPageCount()).toBe(1);
  expect((await download(page, "Diagnostic JSON")).toString()).toContain(detail.split("/").at(-1)!);
  await page.getByRole("link", { name: "Archive" }).click();
  const search = page.getByRole("searchbox");
  await search.fill("no-such-fax");
  await expect(page.getByText(/No matching faxes/)).toBeVisible();
  await search.fill("+1 (202) 555-0123");
  const row = page.locator(".fax-table a").first();
  await expect(row.getByText("Received")).toBeVisible();
  await expect(row.getByText("Delivered")).toBeVisible();
  await row.click();
  await expect(page).toHaveURL(detail);
});

test("saves a cover, builds a mixed packet, corrects the destination and follows delivery", async ({ page }) => {
  await ensureHouseholdLine(page);
  await page.goto("/settings");
  await page.getByRole("link", { name: "Edit the default cover sheet" }).click();
  await page.getByLabel("Sender").fill("Sample household");
  await page.getByRole("button", { name: "Save default cover" }).click();
  await expect(page.getByText("Default cover saved.")).toBeVisible();
  await page.goto("/send");
  await expect(page.getByLabel("Sender")).toHaveValue("Sample household");
  const phone = page.getByLabel("Fax number");
  await phone.fill("6155550123");
  const pdf = await PDFDocument.create();
  pdf.addPage([300, 400]);
  const photo = await page.locator(".brand").screenshot();
  const doc = { name: "sample.pdf", mimeType: "application/pdf", buffer: Buffer.from(await pdf.save()) };
  await page.getByLabel("Add PDF or photos").setInputFiles([
    doc, { name: "sample.png", mimeType: "image/png", buffer: photo }, { ...doc, name: "extra.pdf" },
  ]);
  await page.getByLabel("Remove extra.pdf").click();
  await page.getByLabel("Move sample.png up").click();
  const prepare = page.getByRole("button", { name: "Prepare and preview" });
  await prepare.click();
  const preview = page.getByTitle("Final fax packet preview");
  await expect(preview).toBeVisible();
  expect(await preview.evaluate((element: HTMLCanvasElement) => {
    const pixels = element.getContext("2d")!.getImageData(0, 0, element.width, element.height).data;
    return pixels.some((value, i) => i % 4 === 0 && value < 100 && pixels[i + 3] > 0);
  })).toBe(true);
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.getByRole("button", { name: "Previous" })).toBeEnabled();
  await page.getByRole("button", { name: "Previous" }).click();
  await expect(preview).toBeVisible();
  const packet = await PDFDocument.load(await download(page, "Open or download the PDF"));
  expect(packet.getPageCount()).toBe(3);
  expect(packet.getPage(2).getWidth()).toBe(300);
  await page.getByRole("button", { name: "Edit packet" }).click();
  await phone.fill("6155550145");
  await page.getByLabel("Include a cover sheet").uncheck();
  await prepare.click();
  await expect(preview).toBeVisible();
  await expect(page.locator(".send-line-confirmation")).toContainText("+1 (615) 555-0145");
  await page.getByRole("button", { name: "Send fax" }).click();
  await page.getByRole("link", { name: "Follow transmission" }).click();
  await expect(page.locator(".page-intro .status-badge")).toHaveText("Delivered", { timeout: 15000 });
  await expect(page.locator(".fact-list div").filter({ hasText: "Pages" }).locator("dd")).toHaveText("2");
});

test("checks navigation, error recovery, and layout across every primary page", async ({ page }) => {
  for (const path of ["/", "/fax-line", "/send", "/receive", "/activity", "/archive", "/templates", "/settings", "/diagnostics", "/missing"]) {
    await page.goto(path);
    await expect(page.locator(".page-frame h1")).toBeVisible();
    if (path === "/diagnostics") {
      await page.getByRole("button", { name: "Run checks" }).click();
      const snapshot = page.waitForEvent("download");
      await page.getByRole("button", { name: "Download snapshot" }).click();
      expect(JSON.parse(await readFile(await (await snapshot).path(), "utf8"))).toHaveProperty("database.ok", true);
    }
    const nav = await page.getByRole("navigation").boundingBox();
    const brand = await page.locator(".brand").boundingBox();
    expect(nav!.y >= brand!.y + brand!.height || nav!.x >= brand!.x + brand!.width, path).toBeTruthy();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), path).toBeLessThanOrEqual(1);
  }
  await page.getByRole("link", { name: "Return home" }).click();
  await expect(page).toHaveURL("/");
});

test("updates routing, extends the line, cancels its schedule and releases it", async ({ page, request }) => {
  await setPreferences(request, ["615", "629"]);
  await ensureHouseholdLine(page);
  await page.getByLabel("Forward incoming faxes to").first().fill("updated@example.com");
  await page.getByRole("button", { name: "Save line defaults" }).click();
  await expect(page.locator(".number-email")).toContainText("updated@example.com");
  await page.getByRole("button", { name: "Add 1 month" }).click();
  await expect(page.getByText(/extended by 1 month/)).toBeVisible();
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Keep until released" }).click();
  await expect(page.getByText(/will stay open until you release it/)).toBeVisible();
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Release now" }).click();
  const search = page.getByRole("button", { name: "Search preferred area codes" });
  await expect(search).toBeVisible();
  await search.click();
  await page.locator(".candidate-card").first().click();
  await expect(page.getByRole("button", { name: "Confirm and open line" })).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await setPreferences(request, ["615", "629"]);
});

test("previews a sample fax and respects a phone camera's portrait orientation", async ({ page }) => {
  await ensureHouseholdLine(page);
  await page.goto("/send");
  await page.getByRole("button", { name: "Use a sample PDF and number" }).click();
  await expect(page.getByLabel("Fax number")).toHaveValue("6155550123");
  const jpeg = await page.locator(".brand").screenshot({ type: "jpeg" });
  // EXIF Orientation 6 asks a viewer to rotate the stored landscape pixels 90 degrees.
  const exif = Buffer.from("ffe100224578696600004d4d002a00000008000101120003000000010006000000000000", "hex");
  await page.getByLabel("Add PDF or photos").setInputFiles({
    name: "portrait.jpg", mimeType: "image/jpeg",
    buffer: Buffer.concat([jpeg.subarray(0, 2), exif, jpeg.subarray(2)]),
  });
  await page.getByRole("button", { name: "Prepare and preview" }).click();
  await expect(page.getByText(/portrait.jpg is low resolution/)).toBeVisible();
  await expect(page.getByText(/portrait.jpg is landscape/)).toHaveCount(0);
  const packet = await PDFDocument.load(await download(page, "Open or download the PDF"));
  expect(packet.getPageCount()).toBe(3);
  await page.getByRole("button", { name: "Edit packet" }).click();
  await expect(page.getByLabel("Fax number")).toBeEnabled();
});

test("renders the ink in a Group 4 scanner PDF", async ({ page }) => {
  const pdf = await PDFDocument.create();
  const sheet = pdf.addPage([256, 256]);
  // A 64 x 64 bitonal scan with a contrasting square in its center.
  const bits = Buffer.from("26a0786ffffffffc82e37fffffffffffffffffffffffffffffff8ffffffff0010010", "hex");
  const image = pdf.context.stream(bits, {
    Type: "XObject", Subtype: "Image", Width: 64, Height: 64, BitsPerComponent: 1,
    ColorSpace: "DeviceGray", Filter: "CCITTFaxDecode",
    DecodeParms: { K: -1, Columns: 64, Rows: 64 },
  });
  sheet.node.setXObject(PDFName.of("Scan"), pdf.context.register(image));
  sheet.node.addContentStream(pdf.context.register(pdf.context.stream("q 256 0 0 256 0 0 cm /Scan Do Q")));
  await page.goto("/send");
  await page.getByLabel("Fax number").fill("6155550123");
  await page.getByLabel("Include a cover sheet").uncheck();
  await page.getByLabel("Add PDF or photos").setInputFiles({
    name: "scan.pdf", mimeType: "application/pdf", buffer: Buffer.from(await pdf.save()),
  });
  await page.getByRole("button", { name: "Prepare and preview" }).click();
  const canvas = page.getByTitle("Final fax packet preview");
  await expect(canvas).toBeVisible();
  const contrast = await canvas.evaluate((sheet: HTMLCanvasElement) => {
    const context = sheet.getContext("2d")!;
    const sample = (n: number) => context.getImageData(sheet.width * n, sheet.height * n, 1, 1).data[0]!;
    return Math.abs(sample(0.5) - sample(0.1));
  });
  expect(contrast).toBeGreaterThan(200);
});

test("keeps the packet when another tab releases its sending line", async ({ page }) => {
  await ensureHouseholdLine(page);
  await prepareSend(page, "6155550123");
  const popup = page.waitForEvent("popup");
  await page.getByRole("link", { name: /Manage the household fax line/ }).click();
  const management = await popup;
  management.once("dialog", dialog => dialog.accept());
  await management.getByRole("button", { name: "Release now" }).click();
  await expect(management.getByRole("button", { name: "Search preferred area codes" })).toBeVisible();
  await management.close();
  await page.bringToFront();
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(page.getByRole("heading", { name: "Open a line, then send" })).toBeVisible();
  await expect(page.getByTitle("Final fax packet preview")).toBeVisible();
  await expect(page.getByLabel("Fax number")).toHaveValue("6155550123");
  await expect(page.getByRole("button", { name: "Send fax" })).toHaveCount(0);
});

for (const interrupted of [false, true]) {
  test(interrupted ? "warns against a duplicate send when tracking stops mid-submission" :
    "follows a submission in progress through delivery without a manual refresh", async ({ page }) => {
    let pending = true;
    await page.route("**/api/faxes/pending", route => route.fulfill({ json: {
      fax: {
        id: "pending", direction: "outbound", toNumber: "+16155550123",
        state: pending ? "status_unknown" : "delivered",
        failureCode: pending ? "submission_in_progress" : null,
        createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
      },
      documents: [], events: [], notifications: pending ? [] : [{ state: "delivered" }],
    } }));
    await page.goto("/activity/pending");
    const status = page.locator(".page-intro .status-badge");
    await expect(status).toHaveText("Handing off");
    await expect(page.getByText(/Delivery is uncertain/)).toHaveCount(0);
    pending = false;
    if (interrupted) {
      await page.route("**/api/faxes/pending", route => route.fulfill({ status: 503, json: {} }));
      await expect(page.getByText(/Delivery is uncertain/)).toBeVisible({ timeout: 10_000 });
      await expect(status).toHaveText("Needs review");
    } else {
      await expect(status).toHaveText("Delivered", { timeout: 10_000 });
    }
  });
}
