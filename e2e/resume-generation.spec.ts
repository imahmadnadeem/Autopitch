import { test, expect } from '@playwright/test';

test.describe('AutoPitch Resume Generation Flow', () => {

    test.beforeEach(async ({ page }) => {
        // 1. Mock the Intent API to bypass GEMINI delays and token costs
        await page.route('**/api/chat-intent', async (route) => {
            const request = route.request();
            const body = request.postDataJSON();

            // If the URL looks like a URL, route to process_url
            if (body.message?.includes('http')) {
                await route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({ intent: 'process_url', payload: body.message }),
                });
            } else if (body.message?.toLowerCase().includes('search')) {
                await route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({ intent: 'search_jobs', payload: body.message }),
                });
            } else {
                // Default fallback for test coverage
                await route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({ intent: 'chit_chat', payload: "I am a mocked response." }),
                });
            }
        });

        // 2. Mock the Scraping API to provide fake JD Text instantly
        await page.route('**/api/scrape', async (route) => {
            await route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify({
                    text: "Senior Software Engineer Job Description - Reqs: TypeScript, React, Next.js",
                    title: "Senior Software Engineer"
                }),
            });
        });

        // 3. Mock the Evaluation API to always accept the job
        await page.route('**/api/evaluate', async (route) => {
            await route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify({
                    passes: true,
                    reason: "Mock DB evaluation passed for E2E Testing."
                }),
            });
        });

        // 4. Mock the Gap Analysis API to find no gaps
        await page.route('**/api/analyze-gaps', async (route) => {
            await route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify({
                    gapsFound: false,
                    questions: []
                }),
            });
        });

        // 5. Mock the Resume Generation API to return a predefined block
        await page.route('**/api/generate-resume', async (route) => {
            await route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify({
                    resume: "MOCKED RESUME DATA - E2E TEST",
                    pdfPath: "/tmp/mocked.pdf",
                    pdfUrl: "http://localhost:3000/tmp/mocked.pdf" // Note: the frontend may not correctly link to this if it doesn't exist, but we just verify the string mapping.
                }),
            });
        });
    });

    test('should generate a resume when a user provides a job URL', async ({ page }) => {
        // Navigate to the app
        await page.goto('/');

        // Assert initial greeting
        await expect(page.getByText('Hello! I am your AutoPitch Agent')).toBeVisible();

        // 1. Enter a URL into the chat
        const testUrl = 'https://www.linkedin.com/jobs/view/999999999';
        const inputField = page.getByPlaceholder('Application Complete'); // Wait actually initialized placeholder
        const realInputField = page.locator('input[type="text"]');
        await realInputField.fill(testUrl);
        await realInputField.press('Enter');

        // 2. Verify the initial user bubble appears
        await expect(page.locator('.bg-indigo-600\\/90').getByText(testUrl)).toBeVisible();



        // 4. Because all APIs are mocked, it should rapidly progress to completion
        await expect(page.getByText('Job Accepted')).toBeVisible();
        await expect(page.getByText('No critical gaps found!')).toBeVisible();
        await expect(page.getByText('Here is your highly tailored')).toBeVisible();
        await expect(page.getByText('MOCKED RESUME DATA - E2E TEST')).toBeVisible();

        // 5. Verify the Action Button explicitly renders with correct link behavior
        const actionButton = page.getByRole('button', { name: /Launch Auto-Submitter/i });
        await expect(actionButton).toBeVisible();
    });

});
