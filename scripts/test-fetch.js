const query = "producer dubai";
const searchUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query + " job postings apply")}`;

fetch(searchUrl, {
    headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36',
    },
    signal: AbortSignal.timeout(10000)
}).then(async res => {
    const html = await res.text();
    const hrefRegex = /href="([^"]+)"/g;
    let match;
    const links = new Set();
    while ((match = hrefRegex.exec(html)) !== null) {
        let url = match[1];
        if (url.startsWith('//duckduckgo.com/l/?uddg=')) {
            url = decodeURIComponent(url.replace('//duckduckgo.com/l/?uddg=', '').split('&')[0]);
        }
        if (url.startsWith('http') && !url.includes('duckduckgo.com')) {
            links.add(url);
        }
    }
    console.log(Array.from(links).join('\n'));
}).catch(console.error);
