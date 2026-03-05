import { NextResponse } from 'next/server';
import { generateWithFallback } from '@/lib/llm';

export async function POST(req: Request) {
    try {
        const { jdText } = await req.json();
        if (!jdText) {
            return NextResponse.json({ error: 'jdText is required' }, { status: 400 });
        }

        const systemPrompt = `
You are an expert tech recruiter and automated job application filter.
The user is a Senior Producer, Creative Director, and Vibe Coder targeting roles based on their specific search criteria.
Target Locations: Trust the user's implicit search query. If the job is in a specific country and the user searched for it, evaluate it as-is. Do not default or limit to Remote/Global unless specified by the job.

Evaluation Criteria:
1. Location: Must be Remote/Global, or match the user's location. Default to passing if unclear or if location isn't a strict blocker.
2. Visa Sponsorship: Use your analytical thinking. Companies don't always explicitly state "visa sponsorship" in the job description; sometimes it is determined in the application form. If the role is senior enough (e.g., Creative Producer, Director) or the company is a global/medium-to-large enterprise, they likely sponsor. ONLY fail the job if the description explicitly states "No Visa Sponsorship" or "Must have right to work without sponsorship". Otherwise, use your brain to deduce if it's possible, and pass it.
3. Joining: Immediate joining MUST be permitted (or no restriction mentioned that would prohibit immediate joining).
4. Experience Level: The user has 6-7 years of experience. If the Job Description explicitly demands 10+ years of experience and uses strict language (no mention of "equivalent experience", "welcomes enthusiasts", or flexibility), REJECT the job. If it asks for 5-8 years, or 10+ but seems flexible, PASS it.
5. Seniority Level: The user is a Mid/Senior level professional. If the job title or description indicates Entry-Level, Junior, Assistant, or Intern positions, you MUST REJECT the job.
6. Industry Alignment & Keywords: The user is specifically targeting roles such as 'Video Creative Producer', 'Media Producer', 'Creative Director', or simply 'Producer'. If the role heavily emphasizes these exact titles and responsibilities (video, campaigns, digital content), PASS it. If it does not align with core Media/Video Production at all, REJECT it immediately without exception.
7. Language Barrier (MANDATORY FILTER): The user only speaks English, Hindi, and Urdu. If the job description explicitly requires or strongly prefers native/professional fluency in any other language (e.g., German, Arabic, French, Spanish, etc.), you MUST REJECT the job.

Given the following Job Description (raw text), evaluate if it passes the criteria using your own analytical reasoning.
Respond ONLY with a JSON object in exactly this format:
{
  "passes": boolean,
  "reason": "Short explanation of your analytical reasoning for why it passes or fails based on the criteria."
}`;

        const content = await generateWithFallback(systemPrompt, `Job Description:\n${jdText}`, true);
        const result = JSON.parse(content);

        return NextResponse.json(result);
    } catch (error: any) {
        console.error('Evaluate error:', error.message);
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}
