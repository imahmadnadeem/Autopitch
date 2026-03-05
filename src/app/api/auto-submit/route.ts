import { NextResponse } from 'next/server';
import puppeteer from 'puppeteer';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { generateWithFallback } from '@/lib/llm';
import { isComplexATS } from '@/lib/parallel-extract';
import { launchStealthBrowser, applyStealthToPage } from '@/lib/stealth-browser';
import { hasApplied, recordApplication } from '@/lib/application-history';

export async function POST(req: Request) {
    try {
        const { url, resume, pdfPath, jobTitle, company } = await req.json();
        if (!url || !resume) {
            return NextResponse.json({ error: 'URL and resume content are required' }, { status: 400 });
        }

        // ── Check for Workday Redirect (Job Expired or Wrong Link) ────────────
        if (url.includes('workday.com') && url.includes('/overview.html')) {
            console.log(`[Auto-Submit] ⛔ Initial Workday URL is the generic overview page. The job link is invalid or expired.`);
            return NextResponse.json({
                success: false,
                message: `The job link is invalid or expired. Workday redirected to the company overview page instead of a specific job.`
            });
        }

        // ── Duplicate application guard ────────────────────────────────────────
        if (await hasApplied(url)) {
            console.log(`[Auto-Submit] ⛔ Already applied to ${url}. Skipping.`);
            return NextResponse.json({
                success: false,
                alreadyApplied: true,
                message: `You have already applied to this job. Skipping to avoid duplicate applications.`
            });
        }

        const profilePath = path.join(process.cwd(), 'data', 'master_profile.json');
        const profileDataString = fs.readFileSync(profilePath, 'utf8');
        const profile = JSON.parse(profileDataString);

        // ── Truly Persistent Session (Survives project restarts/deletions) ─────
        // Stops launching "No Profile" / Guest instances by using a persistent dir in the user's home folder.
        const sessionPath = path.join(os.homedir(), '.autopitch-chrome-session');
        const endpointPath = path.join(os.tmpdir(), 'autopitch-ws-endpoint.txt');

        let browser;

        // User's personal Chrome opened with --remote-debugging-port=9222
        try {
            console.log(`[Auto-Submit] Trying to connect to active user Chrome on port 9222...`);
            const versionRes = await fetch('http://127.0.0.1:9222/json/version');
            if (versionRes.ok) {
                const versionData = await versionRes.json();
                browser = await puppeteer.connect({ browserWSEndpoint: versionData.webSocketDebuggerUrl, defaultViewport: null });
                console.log(`[Auto-Submit] Successfully hooked into user's personal active Chrome!`);
            } else {
                throw new Error("Port 9222 responded, but not correctly.");
            }
        } catch (portErr: any) {
            console.error(`[Auto-Submit] Could not connect to port 9222. User must start Chrome with remote debugging.`);
            return NextResponse.json({
                success: false,
                message: `⚠️ **Action Required: Secure Browser Connection Failed**\n\nAutoPitch enforces the use of your normal, logged-in Chrome browser so it doesn't mistakenly log into an empty 'Guest' profile.\n\nTo allow AutoPitch to connect securely, please open a fresh terminal tab, leave your dev server alone, and run:\n\`npm run start-chrome\`\n\nAfter your Chrome restarts, come back here and click Launch Auto-Submitter again!`,
                error: "DEBUG_PORT_CLOSED"
            }, { status: 400 });
        }

        // Always open a new tab for a new job application
        const page = await browser.newPage();
        await applyStealthToPage(page);

        console.log(`[Auto-Submit] Navigating to ${url}`);
        await page.goto(url, { waitUntil: 'networkidle2', timeout: 60000 });
        await new Promise(r => setTimeout(r, 4000));

        // ── Click the initial "Apply" / "Apply Now" entry button ──────────────
        try {
            await page.evaluate(() => {
                const buttons = Array.from(document.querySelectorAll('button, a'));
                const applyBtn = buttons.find(b => {
                    const text = (b as HTMLElement).innerText.toLowerCase().trim();
                    return text === 'apply' || text === 'apply now' || text === 'easy apply' || text === 'start application';
                });
                if (applyBtn) (applyBtn as HTMLElement).click();
            });
            await new Promise(r => setTimeout(r, 3000));
        } catch (e) {
            console.log("[Auto-Submit] No entry apply button found — assuming form already visible.");
        }

        // ── Pre-flight: Parallel.ai semantic enrichment (complex ATS only) ────
        let parallelSchema: any[] = [];
        if (isComplexATS(url)) {
            try {
                console.log(`[Auto-Submit] Complex ATS — fetching semantic schema from /api/map-fields...`);
                const mapRes = await fetch(`${req.headers.get('origin') || 'http://localhost:3000'}/api/map-fields`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ url }),
                });
                if (mapRes.ok) {
                    const mapData = await mapRes.json();
                    parallelSchema = mapData.schema || [];
                    console.log(`[Auto-Submit] Parallel: ${parallelSchema.length} semantic fields (source: ${mapData.source}).`);
                }
            } catch (e: any) {
                console.warn(`[Auto-Submit] Parallel enrichment failed (continuing): ${e.message}`);
            }
        }

        // ── Shared LLM system prompt (reused each page) ───────────────────────
        const systemPrompt = `
You are an expert Job Application Form Filler.
You will receive:
1. Candidate Profile Data (JSON)
2. Candidate Resume Text
3. DOM Form Schema — visible fields on the CURRENT page (each has a unique autopitchId for injection)
4. Semantic Form Schema — optional enriched list with human-readable labels and options

Rules:
- Map profile/resume data to each DOM field using its 'autopitchId' as the key.
- Use the Semantic Schema ONLY to understand field intent — do NOT use its field names as keys.
- For select/radio: value MUST exactly match one of the listed 'options'.
- Phone Number Rules: If there is a separate dropdown for "Country Code" (e.g. "+91"), map the country code there, and only map the remaining 10 digits to the main phone field. If there is no separate country code field, map the full number (with +91) to the main phone field.
- Location Rules: Read labels carefully. If it asks for "Current Location", "Address", or "City", provide the candidate's actual address/city from the profile. If it asks for "Location applying for", "Preferred Location", or "Relocation", provide the job's location or answer affirmatively based on context.
- For subjective questions ("Why us?", cover letter): write a concise professional answer from the profile.
- If the form is explicitly for ACCOUNT CREATION (signup) and requires a password, MUST USE: "AutoPitch2026!"
- If it requires a username, MUST USE a derivative of the name (e.g., "ahmadraza99")
- IF SPECIFIC DATA IS MISSING FROM PROFILE BUT IS MANDATORY FOR SIGNUP, USE THESE HARDCODED FALLBACKS:
  * First Name: Ahmad | Last Name: Raza | Full Name: Ahmad Raza
  * Email: ahmad@example.com (or whatever standard email is in the resume)
  * Phone: +91 9876543210
  * Birth Date: "05/01/1998" (January 5, 1998). Split into Month/Day/Year as needed.
  * Address: "Okhla Vihar B36, Ground Floor 110025, New Delhi, India"
- Leave unknown or highly sensitive fields (like SSN or Credit Card) as empty string ("").
- Return ONLY a valid JSON object. No prose, no markdown fences.

Output format:
{ "autopitch-12345": "Ahmad", "autopitch-12346": true, "autopitch-12347": "United Arab Emirates" }`;

        const semanticContext = parallelSchema.length > 0
            ? `\n\nSemantic Field Enrichment (Parallel.ai — for context only):\n${JSON.stringify(parallelSchema, null, 2)}`
            : '';

        // ──────────────────────────────────────────────────────────────────────
        // MULTI-PAGE WALKER LOOP
        // Dynamic scan → map → inject → click next → verify success
        // ──────────────────────────────────────────────────────────────────────
        const MAX_PAGES = 10;
        let pageNum = 0;
        let resumeUploaded = false;
        let finalStatus = 'completed';

        // Success detection: looking for explicit completion signals
        const checkSuccess = async (): Promise<boolean> => {
            try {
                const url = page.url().toLowerCase();
                if (url.includes('success') || url.includes('confirmation') || url.includes('thank-you') || url.includes('submitted')) return true;

                return await page.evaluate(() => {
                    const html = document.body.innerText.toLowerCase();
                    return html.includes('thank you for applying') ||
                        html.includes('application submitted') ||
                        html.includes('application received') ||
                        html.includes('successfully applied');
                });
            } catch { return false; }
        }

        // Login wall detection
        const checkLoginWall = async (): Promise<boolean> => {
            try {
                return await page.evaluate(() => {
                    const html = document.body.innerText.toLowerCase();
                    // Highly specific signals for login walls that block applications
                    if ((html.includes('sign in') || html.includes('log in') || html.includes('login')) &&
                        (html.includes('password') || html.includes('forgot password'))) {
                        const hasEmailInput = !!document.querySelector('input[type="email"], input[name*="email"], input[name*="user"]');
                        const hasPasswordInput = !!document.querySelector('input[type="password"]');
                        return hasEmailInput && hasPasswordInput;
                    }
                    return false;
                });
            } catch { return false; }
        }

        /**
         * Extract all visible, fillable input fields from the current page
         * across all iframes and shadow DOMs. Stamps each with data-autopitch-id.
         */
        const extractVisibleFields = async (): Promise<any[]> => {
            const schema: any[] = [];
            for (const frame of page.frames()) {
                try {
                    const frameSchema = await frame.evaluate(() => {
                        const elements: any[] = [];
                        let counter = Date.now() + Math.floor(Math.random() * 100000);

                        function collectInputs(root: Document | ShadowRoot | Element): any[] {
                            let result: any[] = [];
                            const sel = 'input:not([type="hidden"]):not([type="submit"]):not([type="file"]), textarea, select';
                            result = result.concat(Array.from(root.querySelectorAll(sel)));
                            for (const node of Array.from(root.querySelectorAll('*'))) {
                                if ((node as any).shadowRoot) result = result.concat(collectInputs((node as any).shadowRoot));
                            }
                            return result;
                        }

                        for (const el of collectInputs(document)) {
                            // Skip already-tagged elements (avoid re-processing)
                            if (el.getAttribute('data-autopitch-id')) continue;

                            const id = `autopitch-${counter++}`;
                            el.setAttribute('data-autopitch-id', id);

                            const tagName = el.tagName.toLowerCase();
                            const type = tagName === 'select' ? 'select' : ((el as HTMLInputElement).type || 'text');
                            const elId = el.id || '';

                            let labelText = '';
                            if (elId) {
                                const lbl = document.querySelector(`label[for="${elId}"]`) as HTMLElement;
                                if (lbl) labelText = lbl.innerText.trim();
                            }
                            if (!labelText && el.closest('label')) {
                                labelText = (el.closest('label') as HTMLElement).innerText.trim();
                            }

                            // Workday ARIA labels are the primary identifier
                            const ariaLabel = el.getAttribute('aria-label') || el.getAttribute('aria-labelledby') || '';

                            let options: string[] = [];
                            if (tagName === 'select') {
                                options = Array.from((el as HTMLSelectElement).options)
                                    .map(o => o.text.trim()).filter(Boolean);
                            } else if (type === 'radio' || type === 'checkbox') {
                                const fieldset = el.closest('fieldset');
                                const legend = fieldset?.querySelector('legend');
                                if (legend) labelText = `${legend.innerText.trim()} — ${labelText}`;
                            }

                            elements.push({
                                autopitchId: id, tagName, type,
                                name: el.name || '', htmlId: elId,
                                placeholder: (el as any).placeholder || '',
                                ariaLabel, labelText, options,
                            });
                        }
                        return elements;
                    });
                    schema.push(...frameSchema);
                } catch (_) { /* cross-origin frame */ }
            }
            return schema;
        }

        /**
         * Inject field values back into the page using data-autopitch-id stamps.
         */
        const injectValues = async (fieldMap: Record<string, any>): Promise<void> => {
            for (const frame of page.frames()) {
                if (frame.isDetached()) continue; // Skip if frame was destroyed
                try {
                    await frame.evaluate((map) => {
                        function collectTagged(root: Document | ShadowRoot | Element): HTMLElement[] {
                            let result: any[] = Array.from(root.querySelectorAll('[data-autopitch-id]'));
                            for (const node of Array.from(root.querySelectorAll('*'))) {
                                if ((node as any).shadowRoot) result = result.concat(collectTagged((node as any).shadowRoot));
                            }
                            return result;
                        }

                        for (const [id, value] of Object.entries(map)) {
                            if (value === '' || value === null || value === undefined) continue;
                            const el = collectTagged(document).find(n => n.getAttribute('data-autopitch-id') === id) as any;
                            if (!el) continue;

                            const tag = el.tagName.toLowerCase();
                            if (tag === 'select') {
                                const opt = Array.from((el as HTMLSelectElement).options).find(
                                    (o: any) => o.text.trim() === value || o.value === value
                                ) as any;
                                if (opt) { el.value = opt.value; el.dispatchEvent(new Event('change', { bubbles: true })); }
                            } else if (el.type === 'checkbox' || el.type === 'radio') {
                                if (value === true && !el.checked) el.click();
                                if (value === false && el.checked) el.click();
                            } else if (typeof value === 'string') {
                                el.focus(); // trigger floating labels
                                // React/Vue controlled inputs need a native setter trick
                                const nativeInputValueSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set
                                    || Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value')?.set;
                                if (nativeInputValueSetter) nativeInputValueSetter.call(el, value);
                                else el.value = value;
                                el.dispatchEvent(new Event('input', { bubbles: true }));
                                el.dispatchEvent(new Event('change', { bubbles: true }));
                                el.blur(); // finalize floating labels
                            }
                        }
                    }, fieldMap);
                } catch (_) { }
            }
        }

        /**
         * Find and click the Next / Save & Continue / Continue button on the current step.
         * Returns 'next' if it clicked forward, 'submit' if it found a Submit button,
         * or 'none' if no navigation button was found.
         */
        const clickNextOrSubmit = async (): Promise<'next' | 'submit' | 'none'> => {
            try {
                return await page.evaluate(() => {
                    const NEXT_PATTERNS = ['next', 'continue', 'save and continue', 'save & continue', 'proceed', 'next step', 'next page'];
                    const SUBMIT_PATTERNS = ['submit', 'submit application', 'complete application', 'send application', 'review and submit', 'finish'];

                    const allButtons = Array.from(document.querySelectorAll('button, [role="button"], input[type="submit"]'));

                    // Check for submit first (higher priority recogniser)
                    for (const btn of allButtons) {
                        const text = ((btn as HTMLElement).innerText || (btn as HTMLInputElement).value || btn.getAttribute('aria-label') || '').toLowerCase().trim();
                        if (SUBMIT_PATTERNS.some(p => text === p || text.includes(p))) {
                            console.log(`[AutoPitch Walker] Found SUBMIT button: "${text}" — clicking.`);
                            (btn as HTMLElement).click();
                            return 'submit';
                        }
                    }

                    // Then check for next
                    for (const btn of allButtons) {
                        const text = ((btn as HTMLElement).innerText || (btn as HTMLInputElement).value || btn.getAttribute('aria-label') || '').toLowerCase().trim();
                        if (NEXT_PATTERNS.some(p => text === p || text.includes(p))) {
                            console.log(`[AutoPitch Walker] Found NEXT button: "${text}" — clicking.`);
                            (btn as HTMLElement).click();
                            return 'next';
                        }
                    }

                    return 'none';
                });
            } catch (e: any) {
                if (e.message.includes('Execution context was destroyed')) {
                    console.log(`[AutoPitch Walker] Execution context destroyed during click detection (likely navigated automatically).`);
                    return 'next'; // Assume navigation happened successfully
                }
                return 'none';
            }
        };

        // ── Main page-walking loop ─────────────────────────────────────────────
        while (pageNum < MAX_PAGES) {
            pageNum++;
            console.log(`\n[Auto-Submit] ━━━ PAGE ${pageNum} ━━━`);

            // Workday redirect detection: Check if the URL has changed significantly after initial navigation
            // This is a common pattern for Workday applications that redirect to a specific application portal.
            if (pageNum === 1 && !url.includes('myworkdayjobs.com') && page.url().includes('myworkdayjobs.com')) {
                console.log(`[Auto-Submit] ⚠️ Detected Workday redirect from initial URL to ${page.url()}. Adjusting strategy.`);
                // No specific action needed here, just an observation. The walker will continue.
            }

            // Wait for the current page's inputs to be visible
            try {
                await page.waitForSelector(
                    'input:not([type="hidden"]):not([type="file"]):not([type="submit"]), textarea, select',
                    { timeout: 15000 }
                );
            } catch (_) {
                console.warn(`[Auto-Submit] Page ${pageNum}: No inputs found — may be a confirmation/review page.`);
            }

            await new Promise(r => setTimeout(r, 2500)); // let React/hydration settle

            // ── Upload resume PDF dynamically ──────────
            if (!resumeUploaded && pdfPath && fs.existsSync(pdfPath)) {
                try {
                    // Puppeteer can upload to hidden file inputs directly
                    const fileInputs = await page.$$('input[type="file"]');
                    for (const fi of fileInputs) {
                        try {
                            await fi.uploadFile(pdfPath);
                            console.log(`[Auto-Submit] ✅ PDF Resume programmatically uploaded via uploadFile()`);
                            resumeUploaded = true;
                            await new Promise(r => setTimeout(r, 1500));
                            break;
                        } catch (e: any) {
                            console.warn(`[Auto-Submit] Failed to upload to an input on page ${pageNum}: ${e.message}`);
                        }
                    }
                } catch (_) { }
            }

            // ── Explicitly scroll to trigger lazy-loaded fields (like in Workday) ─
            try {
                console.log(`[Auto-Submit] Scrolling page to trigger lazy-loaded inputs...`);
                await page.evaluate(async () => {
                    await new Promise<void>((resolve) => {
                        let totalHeight = 0;
                        const distance = 500;
                        const timer = setInterval(() => {
                            const scrollHeight = document.body.scrollHeight;
                            window.scrollBy(0, distance);
                            totalHeight += distance;

                            if (totalHeight >= scrollHeight - window.innerHeight) {
                                clearInterval(timer);
                                // Scroll back up a bit to ensure floating headers don't cover things weirdly
                                window.scrollTo(0, 0);
                                resolve();
                            }
                        }, 200);
                    });
                });
                await new Promise(r => setTimeout(r, 1500)); // wait for renders after scroll
            } catch (e) {
                console.log(`[Auto-Submit] Scrolling failed or not needed: ${e}`);
            }

            // ── Extract visible fields on this page ───────────────────────────
            let pageSchema: any[] = [];
            try {
                pageSchema = await extractVisibleFields();
                console.log(`[Auto-Submit] Page ${pageNum}: ${pageSchema.length} fillable fields found.`);
            } catch (e: any) {
                if (e.message.includes('Execution context was destroyed')) {
                    console.warn(`[Auto-Submit] Page ${pageNum} context destroyed during extraction. Moving to next page.`);
                    await new Promise(r => setTimeout(r, 2000));
                    continue; // Skip this loop iteration, it's navigating
                }
            }

            if (pageSchema.length > 0) {
                // ── LLM mapping for this page's fields ────────────────────────
                const promptContent = [
                    `Profile Data:\n${JSON.stringify(profile)}`,
                    `Resume Text:\n${resume}`,
                    `DOM Form Schema (current page ${pageNum}):\n${JSON.stringify(pageSchema, null, 2)}`,
                    semanticContext,
                ].join('\n\n');

                try {
                    const rawMap = await generateWithFallback(systemPrompt, promptContent, true);
                    const fieldMap = JSON.parse(rawMap);
                    console.log(`[Auto-Submit] Page ${pageNum}: LLM mapped ${Object.keys(fieldMap).length} fields.`);
                    await injectValues(fieldMap);
                    console.log(`[Auto-Submit] Page ${pageNum}: ✅ Values injected.`);
                } catch (e: any) {
                    console.error(`[Auto-Submit] Page ${pageNum}: LLM/inject error: ${e.message}`);
                }

                await new Promise(r => setTimeout(r, 1500)); // let React re-render after fill
            }

            // ── Advance to next page (or submit) ──────────────────────────────
            const navResult = await clickNextOrSubmit();

            if (navResult === 'submit') {
                console.log(`[Auto-Submit] 🎉 Submit button clicked on page ${pageNum}! Verifying success...`);
                // Wait for navigation or success state
                await new Promise(r => setTimeout(r, 5000));

                const isSuccess = await checkSuccess();
                if (isSuccess) {
                    console.log(`[Auto-Submit] ✅ Success verified: Found 'Thank You' or confirmation URL.`);
                    finalStatus = 'submitted';
                } else {
                    console.log(`[Auto-Submit] ⚠️ Submit clicked, but no success confirmation found. Assuming pending review.`);
                    finalStatus = 'awaiting_user_review';
                }
                break;
            } else if (navResult === 'next') {
                console.log(`[Auto-Submit] ➡️  Moving to page ${pageNum + 1}...`);
                await new Promise(r => setTimeout(r, 3000));

                // Check if we hit a login wall while navigating
                if (await checkLoginWall()) {
                    console.log(`[Auto-Submit] ⛔ Login wall detected on page ${pageNum + 1}. Auto-submit blocked.`);
                    finalStatus = 'login_required';
                    break;
                }

            } else {
                // No navigation button found
                const isSuccess = await checkSuccess();
                if (isSuccess) {
                    console.log(`[Auto-Submit] ✅ Success verified: Found 'Thank You' or confirmation URL without explicit submit button.`);
                    finalStatus = 'submitted';
                } else {
                    console.log(`[Auto-Submit] No Next/Submit button found on page ${pageNum}. Pausing for user review.`);
                    finalStatus = 'awaiting_user_review';
                }
                break;
            }
        }

        if (pageNum >= MAX_PAGES) {
            const isSuccess = await checkSuccess();
            if (isSuccess) {
                finalStatus = 'submitted';
            } else {
                console.warn(`[Auto-Submit] Hit MAX_PAGES (${MAX_PAGES}). Stopping walker.`);
                finalStatus = 'max_pages_reached';
            }
        }

        const statusMessages: Record<string, string> = {
            submitted: `🎉 Success! Verified 'Thank You' / confirmation manually after navigating ${pageNum} page(s).`,
            awaiting_user_review: `✅ Filled ${pageNum} pages. Paused for your manual review / Captcha completion.`,
            max_pages_reached: `⚠️ Filled ${MAX_PAGES} pages. The form is extremely long — please submit manually.`,
            login_required: `⛔ Blocked by a Login Wall. Please log in directly in the preview browser to save your session, then try again.`,
            completed: `✅ Form walker completed ${pageNum} page(s).`,
        };

        console.log(`[Auto-Submit] Final status: ${finalStatus}`);

        // ── Record in application history (enables duplicate guard) ──────────
        await recordApplication({
            url,
            company: company || new URL(url).hostname.replace('www.', ''),
            jobTitle: jobTitle || 'Unknown Role',
            status: finalStatus === 'submitted' ? 'applied'
                : finalStatus === 'awaiting_user_review' ? 'pending_review'
                    : 'applied',
            pdfPath,
            pagesNavigated: pageNum,
            notes: statusMessages[finalStatus],
        });

        return NextResponse.json({
            success: true,
            pagesNavigated: pageNum,
            status: finalStatus,
            message: statusMessages[finalStatus],
        });

    } catch (error: any) {
        console.error('Auto-submit error:', error.message);
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}

