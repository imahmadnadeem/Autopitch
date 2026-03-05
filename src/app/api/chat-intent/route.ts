import { NextResponse } from 'next/server';
import { generateWithFallback } from '@/lib/llm';

export async function POST(req: Request) {
    try {
        const { message, uiState } = await req.json();

        if (!message) {
            return NextResponse.json({ error: 'Message is required' }, { status: 400 });
        }

        const systemPrompt = `
You are the natural language intent router for AutoPitch, an AI Job Application Agent.
Based on the user's message and their current UI state, classify their intent.

Current UI States:
- "awaiting_mode": User is on the home screen waiting to start a search or paste a URL.
- "hunting": Agent is searching Serper API.
- "awaiting_answers": The agent found profile gaps and is asking the user a question to generate a resume.
- "finished": The resume has been generated and ready to submit.

Valid Output Intents:
- "search_jobs": User wants to search for jobs (e.g., "Find me jobs at Apple", "search producers in UK").
- "process_url": User pasted a direct URL to a job application they want to apply for.
- "reject_current_job": User wants to skip the current job being evaluated or asked about (e.g., "skip", "reject", "next job").
- "answer_question": User is attempting to answer a gap-fill question asked by the agent (e.g., "Yes I have 5 years in Next.js").
- "chit_chat": General conversation, complaints, or unrecognized commands that should just get a conversational reply.

CRITICAL: Your ONLY output must be a valid JSON object matching this exact format:
{
  "intent": "search_jobs" | "process_url" | "reject_current_job" | "answer_question" | "chit_chat",
  "payload": "Extracted search query, URL, Answer, or ChitChat Response - depending on intent."
}

Rules for Payload Extraction:
- If 'search_jobs': Extract ONLY the raw search query (e.g., "Producer jobs at Apple").
- If 'process_url': Extract the exact URL.
- If 'answer_question': Return the user's answer text.
- If 'reject_current_job': Payload can be empty string "".
- If 'chit_chat': Write a short, friendly conversational reply acknowledging them but guiding them back to tasks.

Respond ONLY with valid JSON. Do not wrap in markdown or backticks.`;

        const rawJsonOutput = await generateWithFallback(systemPrompt, `User Message: "${message}"\nUI State: "${uiState}"`, true);
        const result = JSON.parse(rawJsonOutput);

        return NextResponse.json(result);

    } catch (error: any) {
        console.error('Chat Intent error:', error.message);
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}
