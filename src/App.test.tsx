import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import App from './App';
import { clearFormularyStore, seedFormularyStore } from './services/formularyStore';
import { Medication } from './types/formulary';

const mockMeds: Medication[] = [
  {
    id: 'med-1',
    name: 'Amlodipine Besilate 5mg',
    malBrands: 'MAL19984123A (Norvasc)',
    fukkmSystemGroup: 'Cardiovascular',
    mdc: 'MDC00123',
    neml: 'Yes',
    methodOfPurchase: 'APPL',
    prescriberCategory: 'B',
    indications: 'Hypertension',
    prescribingRestrictions: '',
    dosage: '5mg daily',
    adverseReaction: 'Edema',
    contraindications: 'Hypotension',
    interactions: 'CYP3A4',
    precautions: 'Hepatic',
    isQuota: false,
  },
  {
    id: 'med-2',
    name: 'Perindopril Erbumine 4mg',
    malBrands: 'MAL20010111A (Coversyl)',
    fukkmSystemGroup: 'Cardiovascular',
    mdc: 'MDC00155',
    neml: 'Yes',
    methodOfPurchase: 'APPL',
    prescriberCategory: 'B',
    indications: 'Hypertension, Heart Failure',
    prescribingRestrictions: 'PKD Quota Control',
    dosage: '4mg daily',
    adverseReaction: 'Cough',
    contraindications: 'Angioedema',
    interactions: 'NSAIDs',
    precautions: 'Renal',
    isQuota: true,
  },
];

vi.mock('@tanstack/react-virtual', () => ({
  useVirtualizer: ({ count }: { count: number }) => ({
    getTotalSize: () => count * 110,
    getVirtualItems: () =>
      Array.from({ length: count }, (_, index) => ({
        index,
        start: index * 110,
        size: 110,
      })),
  }),
}));

describe('Formulari App integration', () => {
  beforeEach(async () => {
    window.history.replaceState({}, '', '/');
    await clearFormularyStore();
    localStorage.clear();
    localStorage.setItem('fupkdkl_tour_completed', 'true');
    vi.restoreAllMocks();
    // Never reach the live Google Sheet: a late reply would set state after teardown
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network disabled in tests')));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('renders application title, handles disclaimer acceptance, search, filter, and theme toggle', async () => {
    await seedFormularyStore(mockMeds);

    render(<App />);

    // 1. Disclaimer acceptance
    const acceptBtn = await screen.findByRole('button', {
      name: /I Understand & Agree/i,
    });
    fireEvent.click(acceptBtn);

    // 2. Title rendering
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
    expect(screen.getAllByText(/Pejabat Kesihatan Daerah Kuala Langat/i).length).toBeGreaterThan(0);

    // Open settings to verify Build ID
    const settingsBtn = screen.getByRole('button', { name: /Open Settings/i });
    fireEvent.click(settingsBtn);
    expect(screen.getByText(/App Build ID/i)).toBeInTheDocument();
    const closeSettingsBtn = screen.getByRole('button', { name: /Close settings/i });
    fireEvent.click(closeSettingsBtn);

    // 3. Search execution
    const searchInput = screen.getByRole('searchbox', { name: /Search medications/i });
    fireEvent.change(searchInput, { target: { value: 'Amlodipine' } });

    await waitFor(() => {
      expect(screen.getByText('Amlodipine Besilate 5mg')).toBeInTheDocument();
    });

    // 4. Clear search
    const clearSearchBtn = screen.getByRole('button', { name: /Clear search query/i });
    fireEvent.click(clearSearchBtn);

    // 5. Quick filter toggle with Quota Drugs label
    const quotaFilterBtn = screen.getByRole('button', { name: /Quota/i });
    fireEvent.click(quotaFilterBtn);

    expect(screen.getByText('Perindopril Erbumine 4mg')).toBeInTheDocument();

    // 6. Select medication to open detail dialog
    const medCard = screen.getByRole('button', { name: /View details for Perindopril/i });
    fireEvent.click(medCard);

    expect(screen.getByRole('dialog')).toBeInTheDocument();

    const closeDialogBtn = screen.getByRole('button', { name: /Close medication details/i });
    fireEvent.click(closeDialogBtn);

    // 7. Theme toggle
    const themeBtn = screen.getByRole('button', { name: /Switch to light mode/i });
    fireEvent.click(themeBtn);
    expect(localStorage.getItem('formulary_theme')).toBe('light');
  });

  it('renders Footer as a sibling to main (not inside it)', async () => {
    await seedFormularyStore(mockMeds);
    const { container } = render(<App />);
    
    // Accept disclaimer to render the main app
    const acceptBtn = await screen.findByRole('button', {
      name: /I Understand & Agree/i,
    });
    fireEvent.click(acceptBtn);

    const mainElement = container.querySelector('main');
    const footerElement = container.querySelector('footer');

    expect(mainElement).toBeInTheDocument();
    expect(footerElement).toBeInTheDocument();
    
    // Assert they share the same parent and are siblings
    expect(mainElement?.parentElement).toBe(footerElement?.parentElement);
    // Assert footer is not inside main
    expect(mainElement?.contains(footerElement)).toBe(false);
  });

  it('displays tour invite banner on first launch and starts tour when accepted', async () => {
    await seedFormularyStore(mockMeds);
    localStorage.removeItem('fupkdkl_tour_completed');
    render(<App />);

    const acceptBtn = await screen.findByRole('button', {
      name: /I Understand & Agree/i,
    });
    fireEvent.click(acceptBtn);

    // Assert Tour invite banner is displayed
    const inviteHeading = await screen.findByText('New to Formulari PKD Kuala Langat?');
    expect(inviteHeading).toBeInTheDocument();

    // Click Start Tour
    const startTourBtn = screen.getByRole('button', { name: /Start Tour/i });
    fireEvent.click(startTourBtn);

    // Assert Tour step 1 is rendered
    await waitFor(() => {
      expect(screen.getByText('Search Medications')).toBeInTheDocument();
    });
    expect(screen.getByText('Step 1 of 6')).toBeInTheDocument();

    // Skip tour
    const skipBtn = screen.getByRole('button', { name: /Skip Tour/i });
    fireEvent.click(skipBtn);

    expect(localStorage.getItem('fupkdkl_tour_completed')).toBe('true');
  });

  it('renders InitialLoadScreen when IndexedDB is empty and remote fetch fails', async () => {
    global.fetch = vi.fn().mockRejectedValue(new Error('Network error'));
    render(<App />);

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: /internet connection required/i })
      ).toBeInTheDocument();
    });
  });

  it('navigates to /intro via settings dialog guide button and back to / via Launch App', async () => {
    await seedFormularyStore(mockMeds);
    render(<App />);

    const acceptBtn = await screen.findByRole('button', {
      name: /I Understand & Agree/i,
    });
    fireEvent.click(acceptBtn);

    // Open Settings dialog
    const settingsBtn = screen.getByRole('button', { name: /Open Settings/i });
    fireEvent.click(settingsBtn);

    // Click Guide button inside Settings dialog
    const guideBtn = screen.getByRole('button', { name: /Open App Overview and Installation Guide/i });
    fireEvent.click(guideBtn);

    // Verify IntroPage is rendered
    expect(await screen.findByText('Try the Live Formulary Search')).toBeInTheDocument();

    // Click Launch App
    const launchBtns = screen.getAllByRole('button', { name: /Launch App/i });
    fireEvent.click(launchBtns[0]);

    // Verify Main App is rendered
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
  });

  it('renders National Antibiotic Guideline Section C link in header', async () => {
    await seedFormularyStore(mockMeds);
    render(<App />);

    const acceptBtn = await screen.findByRole('button', {
      name: /I Understand & Agree/i,
    });
    fireEvent.click(acceptBtn);

    const nagLink = screen.getByRole('link', {
      name: /Open MOH National Antibiotic Guideline Section C in Primary Care/i,
    });
    expect(nagLink).toBeInTheDocument();
    expect(nagLink).toHaveAttribute(
      'href',
      'https://sites.google.com/moh.gov.my/nag/contents/section-c-clinical-pathways-in-primary-care?authuser=0'
    );
  });

  it('keeps DataUpdatePrompt open with inline retry notice on stale CDN, then updates on retry', async () => {
    const staleCsv = `Generic Name,MAL Registration / Brand Names,MDC Code,Clinical Indications,Quota Control
"Amlodipine Besilate 5mg","MAL19984123A (Norvasc)","MDC00123","Hypertension","No"`;
    const freshCsv = `Generic Name,MAL Registration / Brand Names,MDC Code,Clinical Indications,Quota Control
"Amlodipine Besilate 5mg","MAL19984123A (Norvasc)","MDC00123","Hypertension","No"
"Metformin 500mg","MAL19910457A","MDC00200","Diabetes","No"`;

    await seedFormularyStore(
      [
        {
          ...mockMeds[0],
          id: 'med-mdc00123-amlodipine-besilate-5mg',
          fukkmSystemGroup: '',
          neml: '',
          methodOfPurchase: '',
          prescriberCategory: '',
          prescribingRestrictions: '',
          dosage: '',
          adverseReaction: '',
          contraindications: '',
          interactions: '',
          precautions: '',
        },
      ],
      { version: '1785409094', lastChecked: 1000 }
    );

    const justPublished = Math.floor(Date.now() / 1000);
    let serveFresh = false;
    global.fetch = vi.fn().mockImplementation((url: string) => {
      const target = String(url);
      if (target.includes('gid=411569782')) {
        return Promise.resolve(
          new Response(`data_version,${justPublished}`, {
            status: 200,
            headers: { 'content-type': 'text/csv' },
          })
        );
      }
      return Promise.resolve(
        new Response(serveFresh ? freshCsv : staleCsv, {
          status: 200,
          headers: { 'content-type': 'text/csv' },
        })
      );
    });

    render(<App />);

    const acceptBtn = await screen.findByRole('button', {
      name: /I Understand & Agree/i,
    });
    fireEvent.click(acceptBtn);

    const updateBtn = await screen.findByRole('button', {
      name: /Update Data Now/i,
    });
    fireEvent.click(updateBtn);

    expect(
      await screen.findByText(/cached formulary data/i)
    ).toBeInTheDocument();
    expect(screen.queryByText(/Formulary Updated/i)).not.toBeInTheDocument();

    serveFresh = true;
    const retryBtn = screen.getByRole('button', { name: /Retry Update/i });
    fireEvent.click(retryBtn);

    await waitFor(() => {
      expect(screen.queryByText(/cached formulary data/i)).not.toBeInTheDocument();
    });
    expect(screen.getByText('Metformin 500mg')).toBeInTheDocument();
  });

  it('normalizes unknown and loosely matching paths back to / via replaceState', async () => {
    await seedFormularyStore(mockMeds);
    window.history.replaceState({}, '', '/intro-fake/unknown');

    render(<App />);

    expect(window.location.pathname).toBe('/');
    expect(
      await screen.findByRole('button', { name: /I Understand & Agree/i })
    ).toBeInTheDocument();
    expect(screen.queryByText('Try the Live Formulary Search')).not.toBeInTheDocument();
  });

  it('renders IntroPage for /intro/ and normalizes the trailing slash to /intro', async () => {
    await seedFormularyStore(mockMeds);
    window.history.replaceState({}, '', '/intro/');

    render(<App />);

    expect(window.location.pathname).toBe('/intro');
    expect(await screen.findByText('Try the Live Formulary Search')).toBeInTheDocument();
  });
});
