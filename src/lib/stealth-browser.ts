import puppeteerExtra from 'puppeteer-extra';
import StealthPlugin from 'puppeteer-extra-plugin-stealth';
import type { Browser } from 'puppeteer';

/**
 * Stealth Browser Factory
 *
 * Returns a puppeteer-extra browser instance with the Stealth plugin active.
 * The stealth plugin spoofs all detectable Puppeteer fingerprints:
 *  - navigator.webdriver = false
 *  - Chrome runtime / extensions simulation
 *  - Language, permissions, WebGL renderer spoofing
 *  - Consistent user-agent
 *
 * Usage:
 *   import { launchStealthBrowser } from '@/lib/stealth-browser';
 *   const browser = await launchStealthBrowser({ headless: false, ... });
 */

// Register the stealth plugin once at module load (idempotent)
puppeteerExtra.use(StealthPlugin());

export interface StealthLaunchOptions {
    headless?: boolean;
    userDataDir?: string;
    args?: string[];
}

export async function launchStealthBrowser(opts: StealthLaunchOptions = {}): Promise<Browser> {
    const launchArgs: any = {
        headless: opts.headless ?? false,
        userDataDir: opts.userDataDir,
        channel: 'chrome', // Ensures Puppeteer uses real Chrome instead of the isolated testing browser
        args: [
            '--window-size=1280,900',
            '--no-sandbox',
            '--disable-setuid-sandbox',
            '--disable-blink-features=AutomationControlled',  // Key: removes the Automation flag
            '--disable-infobars',
            '--disable-dev-shm-usage',
            '--disable-gpu',
            '--lang=en-US,en',
            ...(opts.args || []),
        ],
        ignoreDefaultArgs: ['--enable-automation'],  // Removes "Chrome is being controlled" banner
    };

    const browser = await puppeteerExtra.launch(launchArgs) as unknown as Browser;

    return browser;
}

/**
 * Apply stealth headers and settings to a page object after connecting
 * (useful when reconnecting to an existing browser via WebSocket).
 */
export async function applyStealthToPage(page: any): Promise<void> {
    // Override navigator.webdriver — primary detection vector
    await page.evaluateOnNewDocument(() => {
        Object.defineProperty(navigator, 'webdriver', { get: () => false });
        Object.defineProperty(navigator, 'plugins', { get: () => [1, 2, 3, 4, 5] });
        Object.defineProperty(navigator, 'languages', { get: () => ['en-US', 'en'] });

        // Mask the automation-specific chrome runtime flags
        (window as any).chrome = {
            runtime: {},
            loadTimes: () => { },
            csi: () => { },
            app: {},
        };
    });

    // Use a realistic modern Chrome user agent
    await page.setUserAgent(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36'
    );

    // Match a real browser viewport — avoid the 800x600 Puppeteer default
    await page.setViewport({ width: 1280, height: 900, deviceScaleFactor: 1 });

    // Spoof permissions (Workday checks these)
    await page.setExtraHTTPHeaders({
        'Accept-Language': 'en-US,en;q=0.9',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
    });
}
