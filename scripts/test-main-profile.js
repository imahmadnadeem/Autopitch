const puppeteer = require("puppeteer-extra");
const StealthPlugin = require('puppeteer-extra-plugin-stealth');
puppeteer.use(StealthPlugin());
const path = require('path');
const os = require('os');

(async () => {
    try {
        const userDataDir = path.join(os.homedir(), 'Library/Application Support/Google/Chrome');
        console.log("Using User Data Dir:", userDataDir);
        const browser = await puppeteer.launch({
            headless: false,
            executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
            userDataDir: userDataDir,
            args: ['--no-sandbox', '--disable-setuid-sandbox', '--profile-directory=Default']
        });
        const page = await browser.newPage();
        await page.goto("https://google.com");
        console.log("Launched main profile successfully");
        await new Promise(r => setTimeout(r, 2000));
        await browser.close();
    } catch (e) {
        console.error("Failed:", e.message);
    }
})();
