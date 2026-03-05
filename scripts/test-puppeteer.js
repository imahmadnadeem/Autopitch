const puppeteer = require("puppeteer");

(async () => {
    console.log("Starting Puppeteer launch test...");
    try {
        const browser = await puppeteer.launch({
            headless: false,
            args: [
                '--window-size=1200,800',
                `--app=https://google.com`,
                '--no-sandbox',
                '--disable-setuid-sandbox'
            ]
        });
        console.log("Puppeteer launched successfully.");
        const pages = await browser.pages();
        console.log("Pages:", pages.length);
        process.exit(0);
    } catch (e) {
        console.error("Puppeteer launch failed!", e);
        process.exit(1);
    }
})();
