import fs from 'fs';
import path from 'path';

export interface ExtractResult {
    url: string;
    markdown: string;
    source: 'parallel_api' | 'mock_fixture' | 'puppeteer_fallback';
}

/**
 * Credit-Safe Parallel.ai Extract Client
 *
 * Strategy (in priority order):
 *   1. MOCK  — If PARALLEL_USE_MOCK=true OR no PARALLEL_API_KEY set,
 *              return a local fixture file so we never burn a credit during dev/testing.
 *   2. LIVE  — Only call the real Parallel Extract API when key is present
 *              AND PARALLEL_USE_MOCK is not 'true'.
 *   3. ERROR — Surface a descriptive error; callers decide on fallback.
 *
 * Usage:
 *   const result = await extractPageContent(url, "Extract all form fields...");
 */
export async function extractPageContent(
    url: string,
    objective: string = "Extract all HTML form input fields, their labels, types, placeholder text, and available options"
): Promise<ExtractResult> {

    const apiKey = process.env.PARALLEL_API_KEY;
    const useMock = process.env.PARALLEL_USE_MOCK === 'true' || !apiKey;

    // ─── TIER 1: MOCK (free, instant, for dev/test) ───────────────────────────
    if (useMock) {
        console.log(`[Parallel Extract] 🟡 MOCK MODE — Using local fixture (no API credits used).`);
        const fixturePath = path.join(process.cwd(), 'fixtures', 'workday-mock.json');

        if (!fs.existsSync(fixturePath)) {
            throw new Error(`Mock fixture not found at ${fixturePath}. Run the dev server from project root.`);
        }

        // Serialize the fixture JSON to a markdown-like string that the LLM can parse
        const fixture = JSON.parse(fs.readFileSync(fixturePath, 'utf8'));
        const mockMarkdown = `# Mock Workday Application Form

**Source URL:** ${url}

The following form fields were detected on the application page:

\`\`\`json
${JSON.stringify(fixture, null, 2)}
\`\`\`
`;
        return { url, markdown: mockMarkdown, source: 'mock_fixture' };
    }

    // ─── TIER 2: LIVE PARALLEL.AI API ─────────────────────────────────────────
    console.log(`[Parallel Extract] 🟢 LIVE MODE — Calling Parallel.ai Extract API for: ${url}`);

    const PARALLEL_ENDPOINT = 'https://api.parallel.ai/v1/extract';

    const response = await fetch(PARALLEL_ENDPOINT, {
        method: 'POST',
        headers: {
            'Authorization': `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
            'parallel-beta': 'search-extract-2025-10-10',  // Required beta header
        },
        body: JSON.stringify({
            urls: [url],
            objective,
        }),
    });

    if (!response.ok) {
        const errorBody = await response.text().catch(() => 'No response body');
        if (response.status === 401) {
            throw new Error(`[Parallel] Unauthorized — Check PARALLEL_API_KEY in .env.local`);
        }
        if (response.status === 429) {
            throw new Error(`[Parallel] Rate limit exceeded (100 req/min). Wait and retry.`);
        }
        throw new Error(`[Parallel] API error ${response.status}: ${errorBody}`);
    }

    const data = await response.json();

    // The API returns an array of results, one per URL
    const result = Array.isArray(data.results) ? data.results[0] : data;
    const markdown = result?.content || result?.markdown || result?.text || '';

    if (!markdown) {
        throw new Error(`[Parallel] API returned empty content for ${url}`);
    }

    console.log(`[Parallel Extract] ✅ Extracted ${markdown.length} chars from ${url}`);
    return { url, markdown, source: 'parallel_api' };
}

/**
 * Detect if a URL belongs to a known complex ATS platform
 * that Puppeteer alone struggles with (Workday iframes, SSO walls, etc.).
 * Returns true when the Parallel API should be preferred over Puppeteer.
 */
export function isComplexATS(url: string): boolean {
    const complexPlatforms = [
        'myworkdayjobs.com',
        'wd1.myworkdayjobs.com',
        'wd3.myworkdayjobs.com',
        'workday.com',
        'workable.com',
        'icims.com',
        'successfactors.com',
        'taleo.net',
        'smartrecruiters.com',
    ];
    try {
        const { hostname } = new URL(url);
        return complexPlatforms.some(p => hostname.includes(p));
    } catch {
        return false;
    }
}
