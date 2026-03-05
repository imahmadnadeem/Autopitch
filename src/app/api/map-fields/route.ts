import { NextResponse } from 'next/server';
import { extractPageContent, isComplexATS } from '@/lib/parallel-extract';
import { generateWithFallback } from '@/lib/llm';

/**
 * POST /api/map-fields
 *
 * Body: { url: string }
 *
 * Returns a structured JSON array of all form fields detected on the page.
 * Free-tier safe: defaults to mock data unless PARALLEL_API_KEY is set
 * and PARALLEL_USE_MOCK is not 'true'.
 */
export async function POST(req: Request) {
    try {
        const body = await req.json().catch(() => ({}));
        const { url } = body;

        if (!url) {
            return NextResponse.json({ error: 'url is required' }, { status: 400 });
        }

        const isComplex = isComplexATS(url);
        console.log(`[map-fields] URL: ${url} | Complex ATS: ${isComplex}`);

        // ── Step 1: Extract page content via Parallel.ai (or mock) ───────────
        let extractResult;
        try {
            extractResult = await extractPageContent(
                url,
                "Extract all HTML form input fields. For each field provide: the field name/id, label text, input type (text, email, tel, select, radio, checkbox, textarea, file, url), whether it is required, placeholder text, and all available options for selects/radios."
            );
        } catch (extractError: any) {
            console.error(`[map-fields] Extraction failed: ${extractError.message}`);
            return NextResponse.json(
                { error: `Extraction failed: ${extractError.message}` },
                { status: 502 }
            );
        }

        // ── Step 2: LLM parsing — convert raw markdown to typed JSON schema ──
        const systemPrompt = `You are an expert HTML form parser.

You will receive the extracted content of a job application page (possibly as Markdown or JSON).
Your task: return a structured JSON array of ALL input fields you can identify.

Each item in the array MUST follow this exact schema:
{
  "fieldName": "snake_case identifier (from name, id, or inferred label)",
  "label": "Human-readable label text shown to the user",
  "type": "one of: text | email | tel | url | select | radio | checkbox | textarea | file | number | date",
  "required": true | false,
  "options": ["array", "of", "choices"] (only for select/radio, empty array otherwise),
  "placeholder": "placeholder text if present, else empty string",
  "section": "section/group heading this field belongs to, if identifiable"
}

Rules:
- Do NOT include hidden, submit, or button fields.
- If the input data is already a JSON array of fields, directly reformat it to match the schema above.
- Return ONLY a valid JSON array. No prose, no markdown fences, no explanation.`;

        const userPrompt = `Job application URL: ${url}

Extracted page content:
${extractResult.markdown}`;

        const rawJson = await generateWithFallback(systemPrompt, userPrompt, true);

        let schema: any[] = [];
        try {
            // Handle both array and object wrapping like { "fields": [...] }
            const parsed = JSON.parse(rawJson);
            schema = Array.isArray(parsed) ? parsed : (parsed.fields || parsed.schema || []);
        } catch (parseError: any) {
            console.error(`[map-fields] Failed to parse LLM output as JSON: ${rawJson.slice(0, 200)}`);
            return NextResponse.json({ error: 'LLM returned malformed JSON', raw: rawJson }, { status: 500 });
        }

        console.log(`[map-fields] ✅ Schema extracted: ${schema.length} fields | Source: ${extractResult.source}`);

        return NextResponse.json({
            url,
            source: extractResult.source,
            fieldCount: schema.length,
            isComplexATS: isComplex,
            schema,
        });

    } catch (error: any) {
        console.error('[map-fields] Unhandled error:', error.message);
        return NextResponse.json({ error: error.message || 'Unknown error' }, { status: 500 });
    }
}

export async function GET() {
    return NextResponse.json({
        status: 'ok',
        description: 'POST {url} to extract a structured form schema from any job application page.',
        mockMode: !process.env.PARALLEL_API_KEY || process.env.PARALLEL_USE_MOCK === 'true',
    });
}
