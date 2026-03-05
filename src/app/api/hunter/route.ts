import { NextResponse } from 'next/server';

/**
 * REQUIRED ENVIRONMENT VARIABLE:
 * SERPER_API_KEY - Please add this to your .env file.
 * You can get an API key from https://serper.dev
 */

async function fetchJobs(query: string) {
    if (!process.env.SERPER_API_KEY) {
        throw new Error("SERPER_API_KEY environment variable is missing");
    }

    try {
        // Broaden the search slightly but keep it global. We target known ATS platforms to extract clean URLs
        const broadQuery = `${query} job (greenhouse OR lever OR workday OR careers)`;

        const response = await fetch('https://google.serper.dev/search', {
            method: 'POST',
            headers: {
                'X-API-KEY': process.env.SERPER_API_KEY,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ q: broadQuery, tbs: 'qdr:w' }) // filter by past week
        });

        if (!response.ok) {
            if (response.status === 403 || response.status === 401) {
                throw new Error("Invalid Serper API key or unauthorized.");
            }
            if (response.status === 429) {
                throw new Error("Rate limit exceeded for Serper API.");
            }
            throw new Error(`Serper API returned status ${response.status}`);
        }

        const data = await response.json();

        let jobsList: any[] = [];
        if (data.organic && Array.isArray(data.organic)) {
            jobsList = data.organic;
        }

        if (jobsList.length === 0) {
            return []; // Returns empty results gracefully
        }

        // Parse the API response and map it to return a clean JSON array
        // Fallback to title and snippet since it's an organic web search now
        const validJobs = jobsList.filter((job: any) => isValidJobUrl(job.link));

        return validJobs.map((job: any) => ({
            jobTitle: job.title || "Job Posting",
            companyName: job.companyName || "Multiple Sources / See Link",
            location: job.location || "Location not specified",
            jobDescriptionSnippet: job.snippet || "No description available",
            applicationUrl: job.link || ""
        }));

    } catch (e: any) {
        console.error("Serper API error:", e);
        throw e;
    }
}

/**
 * Validates if a URL looks like a specific job posting rather than a generic company career page.
 */
function isValidJobUrl(url: string): boolean {
    if (!url) return false;

    // Ignore obvious non-job domains
    if (url.includes('linkedin.com') || url.includes('glassdoor.com')) {
        return false;
    }

    // Greenhouse: boards.greenhouse.io/[company]/jobs/[id] or /[company]/[id]
    if (url.includes('greenhouse.io')) {
        return /greenhouse\.io\/[^\/]+\/(jobs\/)?[0-9]+/.test(url) || url.includes('gh_jid=');
    }

    // Lever: jobs.lever.co/[company]/[uuid]
    if (url.includes('lever.co')) {
        return /jobs\.lever\.co\/[^\/]+\/[a-f0-9\-]{36}/.test(url);
    }

    // Workable: apply.workable.com/[company]/j/[id]
    if (url.includes('workable.com')) {
        return /workable\.com\/[^\/]+\/j\/[a-zA-Z0-9]+/.test(url);
    }

    // Workday: myworkdayjobs.com/[tenant]/job/[location]/[title]_[id]
    // Crucially, ignore /overview.html or empty searches
    if (url.includes('workdayjobs.com') || url.includes('myworkdayjobs.com')) {
        if (url.endsWith('/overview.html') || url.endsWith('/login') || url.endsWith('/')) return false;
        return /\/job\/[^\/]+\/[^\/]+/.test(url);
    }

    // If it's a domain we didn't specifically target above, ensure it has a path
    // indicating a specific role/job and isn't just a root career portal.
    const urlObj = new URL(url);
    const path = urlObj.pathname.toLowerCase();

    // Reject root domains or simple /careers paths
    if (path === '/' || path.match(/^\/(careers|jobs|about)\/?$/)) {
        return false;
    }

    // Ensure the path has some complexity indicating an item (e.g. /careers/software-engineer)
    return path.split('/').filter(Boolean).length >= 2;
}

export async function POST(req: Request) {
    try {
        const body = await req.json().catch(() => ({}));
        const { query } = body;

        if (!query) {
            return NextResponse.json({ error: 'Search query is required' }, { status: 400 });
        }

        const mappedJobs = await fetchJobs(query);
        return NextResponse.json(mappedJobs); // Returning as a clear JSON array as requested

    } catch (error: any) {
        console.error('Hunter POST error:', error.message);
        return NextResponse.json({ error: error.message || "An unknown error occurred during the hunt." }, { status: 500 });
    }
}

export async function GET(req: Request) {
    try {
        const { searchParams } = new URL(req.url);
        const query = searchParams.get('query');

        if (!query) {
            return NextResponse.json({ error: 'Search query is required' }, { status: 400 });
        }

        const mappedJobs = await fetchJobs(query);
        return NextResponse.json(mappedJobs); // Returning as a clear JSON array as requested

    } catch (error: any) {
        console.error('Hunter GET error:', error.message);
        return NextResponse.json({ error: error.message || "An unknown error occurred during the hunt." }, { status: 500 });
    }
}
