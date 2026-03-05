import { NextResponse } from 'next/server';
import { generateWithFallback } from '@/lib/llm';
import fs from 'fs';
import path from 'path';

export async function POST(req: Request) {
  try {
    const { jdText } = await req.json();
    if (!jdText) {
      return NextResponse.json({ error: 'jdText is required' }, { status: 400 });
    }

    const profilePath = path.join(process.cwd(), 'data', 'master_profile.json');
    const profileData = fs.readFileSync(profilePath, 'utf8');

    const systemPrompt = `
You are an expert tech recruiter and career coach.
You will receive a Job Description (JD) and a Candidate's Profile (JSON).
Identify ONLY the CRITICAL missing hard skills, qualifications, or experiences asked for in the JD that are not explicitly represented in the profile.
If no critical gaps exist, return an empty array for questions.

If gaps exist, do two things:
1. Formulate a short, simple question for the candidate for each gap.
2. Use "best brain analytics" to provide 3 highly-probable, professional multiple-choice "options" that the candidate could simply click to satisfy that gap (e.g., specific XR/VR project types, tools used, etc.).

Format your output EXACTLY as this JSON format:
{
  "gapsFound": boolean,
  "questions": [
    {
       "question": "Could you describe your experience with immersive technologies like XR?",
       "options": [
          "I have led 3+ campaigns utilizing Unreal Engine for VR.",
          "I have integrated AR filters into social media productions.",
          "I have basic theoretical knowledge but rely on tech teams for execution."
       ]
    }
  ]
}`;

    const userContent = `Job Description:\n${jdText}\n\nCandidate Profile:\n${profileData}`;

    const content = await generateWithFallback(systemPrompt, userContent, true);
    return NextResponse.json(JSON.parse(content));
  } catch (error: any) {
    console.error('Analyze gaps error:', error.message);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
