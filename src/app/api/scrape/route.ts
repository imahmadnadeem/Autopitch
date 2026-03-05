import { NextResponse } from 'next/server';
import puppeteer from 'puppeteer';

export async function POST(req: Request) {
    try {
        const { url } = await req.json();
        if (!url) {
            return NextResponse.json({ error: 'URL is required' }, { status: 400 });
        }

        const browser = await puppeteer.launch({ headless: true });
        try {
            const page = await browser.newPage();

            // Spoof user-agent to bypass basic bot protection (Cloudflare, etc)
            await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36');

            await page.goto(url, { waitUntil: 'networkidle2' });

            const textContext = await page.evaluate(() => {
                const scripts = document.querySelectorAll('script, style');
                scripts.forEach((s) => s.remove());
                return document.body.innerText || '';
            });

            await browser.close();
            return NextResponse.json({ text: textContext });
        } catch (e) {
            await browser.close();
            throw e;
        }
    } catch (error: any) {
        console.error('Scrape error:', error.message);
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}
