const puppeteer = require('puppeteer');

(async () => {
    try {
        console.log('Launching Puppeteer with default user data dir...');
        const browser = await puppeteer.launch({
            executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
            userDataDir: '/Users/ahmad/Library/Application Support/Google/Chrome',
            // Default profile is under this directory
            headless: false,
            args: ['--no-sandbox', '--disable-setuid-sandbox']
        });
        console.log('Connected!');
        const page = await browser.newPage();
        await page.goto('https://example.com');
        console.log('Navigation successful.');
        await browser.close();
    } catch (err) {
        console.error('Error:', err.message);
    }
})();
