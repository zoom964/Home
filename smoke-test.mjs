import { chromium } from "playwright";

const baseUrl = "http://127.0.0.1:5173";

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 960 } });
const page = await context.newPage();

const consoleErrors = [];
const pageErrors = [];
const results = [];

page.on("console", (msg) => {
  if (msg.type() === "error") consoleErrors.push(msg.text());
});

page.on("pageerror", (err) => {
  pageErrors.push(String(err));
});

page.on("dialog", async (dialog) => {
  await dialog.accept();
});

function field(label) {
  return page.locator(".form-group").filter({ hasText: label }).locator("input, textarea, select").first();
}

async function openApp() {
  await page.goto(baseUrl, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2800);
  await page.getByRole("button", { name: "المدير العام", exact: true }).waitFor({ timeout: 15000 });
}

async function loginAs(roleLabel, email, password, expectedTitle) {
  await openApp();
  await page.getByRole("button", { name: roleLabel, exact: true }).click();
  await field("البريد الإلكتروني").fill(email);
  await field("كلمة المرور").fill(password);
  await page.getByRole("button", { name: "دخول للنظام" }).click();
  await page.locator(".page-title").filter({ hasText: expectedTitle }).first().waitFor({ timeout: 15000 });
}

async function logout() {
  await page.locator("button.logout-btn").click();
  await page.getByRole("button", { name: "المدير العام", exact: true }).waitFor({ timeout: 15000 });
}

async function openNav(label) {
  await page.locator("button.nav-item").filter({ hasText: label }).first().click();
}

async function searchAndOpen(query, expectedResultText, expectedPageTitle) {
  const searchBox = page.locator(".topbar .search-box");
  const input = searchBox.locator("input");
  await input.fill(query);
  const firstResult = searchBox.locator("div[style*='cursor: pointer']").first();
  await firstResult.waitFor({ timeout: 10000 });
  const text = (await firstResult.textContent()) || "";
  if (!text.includes(expectedResultText)) {
    throw new Error(`Expected search result to contain "${expectedResultText}" for query "${query}", got: ${text}`);
  }
  await firstResult.click();
  await page.locator(".page-title").filter({ hasText: expectedPageTitle }).first().waitFor({ timeout: 10000 });
}

async function closeNotificationDetail() {
  await page.locator("div[style*='z-index: 211'] button.btn.btn-sm.btn-secondary.btn-icon").click();
  await page.locator("div[style*='z-index: 211']").waitFor({ state: "hidden", timeout: 10000 });
}

async function waitForAiWindow() {
  await page.locator(".il-window").waitFor({ timeout: 10000 });
  await page.locator(".il-msg.user").last().waitFor({ timeout: 10000 });
  await page.waitForTimeout(1700);
  await page.locator(".il-msg.ai").last().waitFor({ timeout: 10000 });
}

try {
  await openApp();
  await page.evaluate(() => localStorage.clear());
  await openApp();
  results.push("Opened app and reset local storage");

  await loginAs("المدير العام", "admin@il.com", "admin123", "بوابة المدير العام");
  results.push("Director login OK");

  await searchAndOpen("من", "منى السيد", "العملاء");
  await searchAndOpen("NC-A-101", "NC-A-101", "الوحدات");
  results.push("Global search returned exact results from first letters");

  await openNav("العملاء");
  await page.getByRole("button", { name: "عميل جديد" }).click();
  await field("الاسم الكامل *").fill("عميل اختبار شامل");
  await field("رقم الهاتف *").fill("01555555555");
  await page.getByRole("button", { name: "حفظ بيانات العميل" }).click();
  await page.locator("text=عميل اختبار شامل").first().waitFor({ timeout: 10000 });
  results.push("Director added client");

  await openNav("الوحدات");
  await page.locator("button").filter({ hasText: "تفاصيل" }).first().click();
  await page.locator("text=بيانات الوحدة").waitFor({ timeout: 10000 });
  await page.locator(".page-header button").first().click();
  results.push("Opened unit details");

  await openNav("المهام");
  await page.getByRole("button", { name: "مهمة جديدة" }).click();
  await field("عنوان المهمة *").fill("مهمة اختبار من المتصفح");
  await field("الوصف والملاحظات").fill("تمت إضافتها أثناء الاختبار الآلي.");
  await page.locator(".modal select").nth(1).selectOption({ index: 1 });
  await page.getByRole("button", { name: "حفظ المهمة" }).click();
  await page.locator("text=مهمة اختبار من المتصفح").first().waitFor({ timeout: 10000 });
  results.push("Director created task");

  await page.locator(".notif-btn").click();
  await page.locator(".notif-item").first().click();
  await page.locator("text=التفاصيل المرتبطة").waitFor({ timeout: 10000 });
  await page.getByRole("button", { name: "افتح مع IL" }).click();
  await waitForAiWindow();
  await page.locator(".il-header button").click();
  results.push("Notification detail and AI handoff OK");

  await openNav("الإعدادات");
  await page.locator("input[type='number']").first().fill("65000000");
  await page.getByRole("button", { name: /تحديث الهدف/ }).click();
  await page.getByRole("button", { name: "الوضع الداكن" }).click();
  await page.waitForFunction(() => document.documentElement.dataset.theme === "dark");
  await page.getByRole("button", { name: "الوضع الفاتح" }).click();
  await page.waitForFunction(() => document.documentElement.dataset.theme === "light");
  const monthlyTarget = await page.evaluate(() => JSON.parse(localStorage.getItem("il-real-estate-os-v3")).monthlyTarget);
  if (monthlyTarget !== 65000000) {
    throw new Error(`Expected monthlyTarget to persist as 65000000, got ${monthlyTarget}`);
  }
  results.push("Settings page saved target and toggled theme");

  await logout();
  results.push("Director logout OK");

  await loginAs("التسويق", "sara@il.com", "123456", "بوابة التسويق");
  await field("صف ما تريد نشره").fill("شقة فاخرة في نور سيتي");
  await page.getByRole("button", { name: "توليد بوست بـ IL" }).click();
  await page.getByRole("button", { name: "نسخ" }).waitFor({ timeout: 10000 });
  results.push("Marketing content generation OK");
  await logout();
  results.push("Marketing logout OK");

  await loginAs("المبيعات", "sales@il.com", "123456", "بوابة المبيعات");
  await field("عنوان الطلب").fill("طلب حملة اختبار");
  await page.getByRole("button", { name: "إرسال الطلب للتسويق" }).click();
  await page.getByRole("button", { name: "حفظ تقرير اليوم" }).click();
  results.push("Sales portal actions OK");
  await logout();
  results.push("Sales logout OK");

  await loginAs("الاستقبال", "rec@il.com", "123456", "بوابة الاستقبال");
  await field("اسم العميل بالكامل").fill("زائر اختبار");
  await field("رقم الهاتف").fill("01666666666");
  await page.locator("select").nth(0).selectOption("visit");
  await page.locator("select").nth(1).selectOption({ index: 1 });
  await page.getByRole("button", { name: "حفظ وإرسال الإشعار" }).click();
  await page.locator("text=زائر اختبار").first().waitFor({ timeout: 10000 });
  results.push("Reception portal register visitor OK");
  await logout();
  results.push("Reception logout OK");

  await loginAs("إدخال البيانات", "data@il.com", "123456", "بوابة إدخال البيانات");
  const unitCode = `AUTO-${Date.now().toString().slice(-5)}`;
  await field("كود الوحدة").fill(unitCode);
  await field("المشروع").fill("مشروع اختبار");
  await field("الموقع").fill("نور");
  await page.getByRole("button", { name: "حفظ الوحدة وتوزيعها" }).click();
  await page.locator(`text=${unitCode}`).first().waitFor({ timeout: 10000 });
  results.push("Data entry created unit OK");
  await logout();
  results.push("Data entry logout OK");

  await loginAs("المصور", "photo@il.com", "123456", "بوابة المصور");
  results.push("Photographer portal OK");
  await logout();

  await loginAs("المصمم", "design@il.com", "123456", "بوابة المصمم");
  results.push("Designer portal OK");
  await logout();

  await loginAs("المونتير", "editor@il.com", "123456", "بوابة المونتير");
  results.push("Editor portal OK");
  await logout();

  await loginAs("ما بعد البيع", "aftersales@il.com", "123456", "ما بعد البيع");
  results.push("After sales portal OK");
  await logout();

  console.log("SMOKE_RESULTS_START");
  results.forEach((line) => console.log(line));
  console.log("SMOKE_RESULTS_END");
  console.log("CONSOLE_ERRORS", JSON.stringify(consoleErrors));
  console.log("PAGE_ERRORS", JSON.stringify(pageErrors));

  if (consoleErrors.length || pageErrors.length) {
    process.exitCode = 2;
  }
} catch (error) {
  await page.screenshot({ path: "smoke-failure.png", fullPage: true }).catch(() => {});
  console.error("CONSOLE_ERRORS_SO_FAR", JSON.stringify(consoleErrors));
  console.error("PAGE_ERRORS_SO_FAR", JSON.stringify(pageErrors));
  console.error("HTML_SNIPPET", await page.content().catch(() => ""));
  console.error("SMOKE_FAILED", error);
  process.exitCode = 1;
} finally {
  await browser.close();
}
