import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const MOCK_VERSION_CSV = 'data_version,1734000000\n';

const MOCK_FORMULARY_CSV = `Generic Name,FUKKM System/Group,MDC,NEML,Method of Purchase,Category,Indications,Prescribing Restrictions,Dosage,Adverse Reaction,Contraindications,Interactions,Precautions,is_quota,MAL_Brands
"Amlodipine Besilate 5mg Tablet","Cardiovascular System > Calcium Channel Blockers","C08CA01000T1001XX","Yes","APPL","B","Essential hypertension, chronic stable angina","None","5mg once daily, max 10mg once daily","Peripheral edema, dizziness","Severe hypotension","Simvastatin, CYP3A4 inhibitors","Hepatic impairment","FALSE","MAL19984123A (Norvasc)"
"Insulin Aspart 100 IU/ml Injection","Alimentary Tract and Metabolism > Insulins","A10AB05000P3001XX","Yes","Government Contract","A/KK","Diabetes mellitus requiring rapid-acting insulin","PKD Quota Control — FMS initiation only","Individualised prandial dosing","Hypoglycaemia","Hypoglycaemia","Beta-blockers","Rotate injection sites","TRUE","MAL20013456A (NovoRapid)"
`;

test.describe('Palmedex PWA', () => {
  test.beforeEach(async ({ page }) => {
    await page.route('https://docs.google.com/spreadsheets/**', async (route) => {
      const url = route.request().url();
      if (url.includes('gid=411569782')) {
        await route.fulfill({
          status: 200,
          contentType: 'text/csv; charset=utf-8',
          body: MOCK_VERSION_CSV,
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'text/csv; charset=utf-8',
        body: MOCK_FORMULARY_CSV,
      });
    });

    await page.goto('/');
  });

  test('displays first-visit disclaimer and allows acceptance', async ({ page }) => {
    const disclaimerHeading = page.getByRole('heading', {
      name: /Medical Disclaimer & Terms of Use/i,
    });
    await expect(disclaimerHeading).toBeVisible();

    const acceptBtn = page.getByRole('button', {
      name: /I Understand & Agree/i,
    });
    await acceptBtn.click();

    await expect(disclaimerHeading).not.toBeVisible();
  });

  test('executes multi-field fuzzy search and filters medications', async ({ page }) => {
    // Accept disclaimer first
    await page.getByRole('button', { name: /I Understand & Agree/i }).click();

    // Type in search bar
    const searchInput = page.getByRole('searchbox', { name: /Search medications/i });
    await searchInput.fill('amlodpine'); // Typo test

    await expect(page.getByText(/Amlodipine/i).first()).toBeVisible();
  });

  test('toggles quick filters for quota-controlled medications', async ({ page }) => {
    await page.getByRole('button', { name: /I Understand & Agree/i }).click();

    const quotaFilterBtn = page.getByRole('button', {
      name: /Quota/i,
    });
    await quotaFilterBtn.click();

    await expect(page.getByText(/Quota Control/i).first()).toBeVisible();
  });

  test('opens medication details modal and verifies Quest3+ link', async ({ page }) => {
    await page.getByRole('button', { name: /I Understand & Agree/i }).click();

    // Click first medication card
    const firstMedCard = page.getByRole('button', { name: /View details/i }).first();
    await firstMedCard.click();

    // Verify native dialog header and Quest3+ link
    const modalTitle = page.getByRole('heading', { level: 2 }).first();
    await expect(modalTitle).toBeVisible();

    const questLink = page.getByRole('link', { name: /Quest3\+ BPFK Portal/i }).first();
    await expect(questLink).toBeVisible();
    await expect(questLink).toHaveAttribute('target', '_blank');

    // Close modal
    const closeBtn = page.getByRole('button', { name: /Close medication details/i });
    await closeBtn.click();
    await expect(modalTitle).not.toBeVisible();
  });

  test('toggles theme mode between light and dark', async ({ page }) => {
    await page.getByRole('button', { name: /I Understand & Agree/i }).click();

    const themeToggleBtn = page.getByRole('button', { name: /Switch to/i });
    await themeToggleBtn.click();

    const htmlElement = page.locator('html');
    await expect(htmlElement).toHaveClass(/light/);
  });

  test('passes automated WCAG 2.1 AA accessibility audit', async ({ page }) => {
    await page.getByRole('button', { name: /I Understand & Agree/i }).click();

    const accessibilityScanResults = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();

    expect(accessibilityScanResults.violations).toEqual([]);
  });

  for (const colorScheme of ['light', 'dark'] as const) {
    test(`medication details pass the accessibility audit in ${colorScheme} mode`, async ({
      page,
    }) => {
      await page.getByRole('button', { name: /I Understand & Agree/i }).click();
      const html = page.locator('html');
      if (!(await html.evaluate((el, mode) => el.classList.contains(mode), colorScheme))) {
        await page.getByRole('button', { name: /Switch to/i }).click();
      }
      await expect(html).toHaveClass(new RegExp(colorScheme));

      // The second drug is quota-controlled, so the amber restriction box is covered too
      for (const name of [/Amlodipine/i, /Insulin Aspart/i]) {
        await page.getByRole('button', { name: /View details/i }).filter({ hasText: name }).click();
        await page.getByRole('button', { name: 'Dosage', exact: true }).click();
        await expect(page.getByRole('heading', { name: 'Dosage & Administration' })).toBeInViewport();

        const results = await new AxeBuilder({ page })
          .include('dialog[open]')
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
          .analyze();
        expect(results.violations).toEqual([]);
        await page.getByRole('button', { name: /Close medication details/i }).click();
      }
    });
  }
});
