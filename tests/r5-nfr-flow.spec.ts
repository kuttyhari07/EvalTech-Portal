import { test, expect } from '@playwright/test';

const BASE_URL = process.env.BASE_URL || 'http://127.0.0.1:4173';

test.describe('EvalTech R5 & NFR Verification Flow', () => {
  test('first-run 5-step onboarding displays, speaks in selected language, and replays on demand', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.removeItem('evaltech_onboarding_done');
      localStorage.setItem('evaltech_language', 'en');

      const spokenLog: Array<{ text: string; lang: string }> = [];
      (window as any).__spokenLog = spokenLog;

      Object.defineProperty(window, 'SpeechSynthesisUtterance', {
        configurable: true,
        writable: true,
        value: function (this: any, text: string) {
          this.text = text;
          this.lang = '';
          this.rate = 1;
          this.pitch = 1;
          this.voice = null;
        },
      });

      Object.defineProperty(window, 'speechSynthesis', {
        configurable: true,
        writable: true,
        value: {
          cancel: () => {},
          getVoices: () => [
            { name: 'Telugu India', lang: 'te-IN' },
            { name: 'Hindi India', lang: 'hi-IN' },
            { name: 'Tamil India', lang: 'ta-IN' },
            { name: 'English US', lang: 'en-US' },
          ],
          speak: (utterance: any) => {
            spokenLog.push({ text: utterance?.text || '', lang: utterance?.lang || '' });
          },
        },
      });
    });

    await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' });

    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('Step 1 of 5');

    // Switch language to Telugu inside onboarding and verify TTS uses te-IN
    await dialog.getByRole('button', { name: /Telugu/i }).click();
    await dialog.locator('[data-testid="onboarding-speak-btn"]').click();

    const spokenAfterTe = await page.evaluate(() => (window as any).__spokenLog);
    expect(spokenAfterTe.length).toBeGreaterThan(0);
    expect(spokenAfterTe[spokenAfterTe.length - 1].lang).toBe('te-IN');

    // Step through steps 1->2->3->4->5 and click Finish (5 clicks total)
    for (let i = 0; i < 5; i++) {
      await dialog.locator('button').last().click();
    }
    await expect(dialog).toBeHidden();

    // Replay onboarding using Guide button (matches accessible aria-label across EN/TE/HI/TA)
    await page.getByRole('button', { name: /గైడ్|Guide|मार्गदर्शिका|गाइड|வழிகாட்டி/i }).first().click();
    await expect(dialog).toBeVisible();
  });

  test('switches cleanly across English, Telugu, Hindi, and Tamil on main screens', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('evaltech_onboarding_done', 'true');
    });

    await page.goto(`${BASE_URL}/login`, { waitUntil: 'domcontentloaded' });

    const selector = page.locator('select[aria-label]:visible').first();
    await expect(selector).toBeVisible();
    const heading = page.locator('h2').first();

    await selector.selectOption('te');
    await expect(heading).toContainText('సైన్ ఇన్');

    await selector.selectOption('hi');
    await expect(heading).toContainText('साइन इन');

    await selector.selectOption('ta');
    await expect(heading).toContainText('உள்நுழைக');

    await selector.selectOption('en');
    await expect(heading).toContainText('Sign In to EvalTech');
  });

  test('renders key routes on 360px phone viewport with zero horizontal overflow', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.addInitScript(() => {
      localStorage.setItem('evaltech_onboarding_done', 'true');
    });

    for (const route of ['/', '/login', '/register', '/exam/join', '/student/results']) {
      await page.goto(`${BASE_URL}${route}`, { waitUntil: 'domcontentloaded' });
      await expect(page.locator('select[aria-label]:visible').first()).toBeVisible();

      const metrics = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        langSelectLabelCount: document.querySelectorAll('select[aria-label]').length,
      }));

      expect(metrics.scrollWidth, `Horizontal overflow detected on ${route}`).toBeLessThanOrEqual(metrics.innerWidth);
      expect(metrics.langSelectLabelCount).toBeGreaterThan(0);
    }
  });

  test('main user flow navigation: Landing -> Exam Join -> Login -> Results', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('evaltech_onboarding_done', 'true');
    });

    await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('h1')).toBeVisible();

    await page.goto(`${BASE_URL}/exam/join`, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('input')).toBeVisible();

    await page.goto(`${BASE_URL}/student/results`, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('form')).toBeVisible();

    await page.goto(`${BASE_URL}/login`, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('form')).toBeVisible();
  });

  test('global AI Voice assistant reads active page aloud in selected language', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('evaltech_onboarding_done', 'true');
      localStorage.setItem('evaltech_language', 'en');

      const spokenLog: Array<{ text: string; lang: string }> = [];
      (window as any).__spokenLog = spokenLog;

      Object.defineProperty(window, 'SpeechSynthesisUtterance', {
        configurable: true,
        writable: true,
        value: function (this: any, text: string) {
          this.text = text;
          this.lang = '';
          this.rate = 1;
          this.pitch = 1;
          this.voice = null;
        },
      });

      Object.defineProperty(window, 'speechSynthesis', {
        configurable: true,
        writable: true,
        value: {
          cancel: () => {},
          getVoices: () => [{ name: 'Hindi India', lang: 'hi-IN' }],
          speak: (utterance: any) => {
            spokenLog.push({ text: utterance?.text || '', lang: utterance?.lang || '' });
          },
        },
      });
    });

    await page.goto(`${BASE_URL}/login`, { waitUntil: 'domcontentloaded' });
    await page.locator('select[aria-label]:visible').first().selectOption('hi');

    await page.locator('[data-voice-assistant="true"] button').first().click();

    const log = await page.evaluate(() => (window as any).__spokenLog);
    expect(log.length).toBeGreaterThan(0);
    expect(log[log.length - 1].lang).toBe('hi-IN');
    expect(log[log.length - 1].text).toContain('साइन इन');
  });
});
