import { test, expect } from '@playwright/test';

const BASE_URL = process.env.BASE_URL || 'https://eval-tech-portal.vercel.app';

test.describe('EvalTech Live Website Full Audit', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('evaltech_onboarding_done', 'true');
      localStorage.setItem('evaltech_language', 'en');
    });
  });

  test('API /api/health is healthy and DB connected', async ({ request }) => {
    const res = await request.get(`${BASE_URL}/api/health`);
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.status).toBe('healthy');
    expect(body.services?.database).toBe('connected');
    expect(body.services?.api).toBe('operational');
  });

  test('Landing page renders cleanly, all images load, interactive tabs/pricing/FAQ work', async ({ page }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    const failedResponses: { url: string; status: number }[] = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('response', (res) => {
      if (res.status() >= 400 && !res.url().includes('favicon')) {
        failedResponses.push({ url: res.url(), status: res.status() });
      }
    });

    await page.goto(BASE_URL, { waitUntil: 'networkidle' });

    await expect(page.getByRole('heading', { level: 1 })).toContainText('Conduct & Evaluate Exams');
    await expect(page.getByRole('button', { name: /Start Free Examination Workspace/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /Join Live Exam with Code/i })).toBeVisible();

    const brokenImages = await page.evaluate(() =>
      Array.from(document.querySelectorAll('img'))
        .filter((img) => !img.complete || img.naturalWidth === 0)
        .map((img) => img.src)
    );
    expect(brokenImages).toEqual([]);

    // Interactive Preview Tabs
    await page.getByRole('button', { name: 'Analytics & Results' }).click();
    await expect(page.getByText('Automated Grading Status')).toBeVisible();

    await page.getByRole('button', { name: 'AI Question Generator' }).click();
    await expect(page.getByText('AI Question Generator Ready')).toBeVisible();

    await page.getByRole('button', { name: 'Student Exam View' }).click();
    await expect(page.getByText('Idempotent Consumer Pattern')).toBeVisible();

    // Pricing Toggle Monthly <-> Annual
    await page.getByRole('button', { name: /Annual Commitment/i }).click();
    await expect(page.getByText('₹14,990')).toBeVisible();
    await page.getByRole('button', { name: /Monthly Flexible/i }).click();
    await expect(page.getByText('₹1,499')).toBeVisible();

    // FAQ Accordion
    const faqBtn = page.getByRole('button', { name: /Can students take examinations/i });
    await faqBtn.click();
    await expect(page.getByText(/unique 6-character exam access code/i)).toBeVisible();

    const desktopOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(desktopOverflow).toBe(false);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
    expect(failedResponses).toEqual([]);
  });

  test('Mobile viewport (390x844) renders without horizontal overflow', async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    await page.goto(BASE_URL, { waitUntil: 'networkidle' });

    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const mobileOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(mobileOverflow).toBe(false);
    await context.close();
  });

  test('Login page portal switcher & invalid login feedback', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto(`${BASE_URL}/login`, { waitUntil: 'domcontentloaded' });
    await expect(page.getByText('Sign In to EvalTech')).toBeVisible();

    // Staff portal invalid login shows clean error alert
    await page.getByPlaceholder(/you@|institution|email/i).fill('nonexistent.audit@example.com');
    await page.locator('input[type="password"]').fill('WrongPass123!');
    await page.getByRole('button', { name: /Sign In/i }).click();
    await expect(page.locator('.bg-rose-50')).toBeVisible({ timeout: 10000 });

    // Switch to Student Portal
    await page.getByRole('button', { name: /Student Portal/i }).click();
    await expect(page.locator('input[type="password"]')).toBeVisible();

    expect(pageErrors).toEqual([]);
  });

  test('Register page role switcher shows Organization field', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto(`${BASE_URL}/register`, { waitUntil: 'domcontentloaded' });
    await expect(page.getByText('Create Your Examination Workspace')).toBeVisible();
    await page.getByRole('button', { name: /Organization/i }).click();
    await expect(page.getByPlaceholder(/Oxford Academy/i)).toBeVisible();
    await page.getByRole('button', { name: /Individual Staff/i }).click();

    expect(pageErrors).toEqual([]);
  });

  for (const route of ['/forgot-password', '/reset-password', '/verify-email', '/join-org']) {
    test(`Public auth route ${route} renders cleanly without errors`, async ({ page }) => {
      const pageErrors: string[] = [];
      page.on('pageerror', (err) => pageErrors.push(err.message));

      await page.goto(`${BASE_URL}${route}`, { waitUntil: 'domcontentloaded' });
      await expect(page.locator('#root')).not.toBeEmpty();
      await page.waitForTimeout(800);
      const bodyLen = await page.evaluate(() => document.body.innerText.trim().length);
      expect(bodyLen).toBeGreaterThan(20);
      expect(pageErrors).toEqual([]);
    });
  }

  test('Exam Join (/exam/join) handles invalid exam code gracefully', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto(`${BASE_URL}/exam/NOPE99`, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('body')).toContainText(/not found|invalid|code|exam/i, { timeout: 10000 });
    expect(pageErrors).toEqual([]);
  });

  test('Verify Credential handles invalid token gracefully', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto(`${BASE_URL}/verify-credential/invalid-test-token-123`, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('body')).toContainText(/invalid|expired|not found|failed|error/i, { timeout: 10000 });
    expect(pageErrors).toEqual([]);
  });

  test('Unknown route redirects cleanly to home page', async ({ page }) => {
    await page.goto(`${BASE_URL}/non-existent-route-audit-xyz`, { waitUntil: 'domcontentloaded' });
    await expect(page).toHaveURL(new RegExp(`^${BASE_URL.replace(/\./g, '\\.')}/?$`));
  });

  const protectedRoutes = [
    '/staff',
    '/staff/classes',
    '/staff/students',
    '/staff/questions',
    '/staff/exams',
    '/staff/results',
    '/staff/billing',
    '/org',
    '/org/staff',
    '/org/classes',
    '/admin',
    '/admin/tenants',
    '/admin/users',
    '/admin/audit-logs',
    '/student/dashboard',
    '/student/practice',
  ];

  for (const route of protectedRoutes) {
    test(`Protected route ${route} redirects unauthenticated user to /login`, async ({ page }) => {
      await page.goto(`${BASE_URL}${route}`, { waitUntil: 'domcontentloaded' });
      await expect(page).toHaveURL(/\/login/, { timeout: 15000 });
    });
  }
});
