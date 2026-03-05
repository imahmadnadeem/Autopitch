import { NextResponse } from 'next/server';
import { generateWithFallback } from '@/lib/llm';
import fs from 'fs';
import path from 'path';
import puppeteer from 'puppeteer';
import { generateResumeHtml, ResumeData } from './htmlTemplate';

function generatePlainTextPreview(data: ResumeData): string {
  let text = `${data.fullName}\n`;
  text += `${data.location} | ${data.phone} | ${data.email}\n\n`;

  if (data.profile) text += `--- PROFILE ---\n${data.profile}\n\n`;
  if (data.professionalSkills || data.technicalSkills) {
    text += `--- SKILLS ---\nProfessional: ${data.professionalSkills || 'N/A'}\nTechnical: ${data.technicalSkills || 'N/A'}\n\n`;
  }

  if (data.experience && data.experience.length > 0) {
    text += `--- EXPERIENCE ---\n`;
    data.experience.forEach(exp => {
      text += `${exp.role} at ${exp.company} (${exp.startDate} - ${exp.endDate})\n`;
      exp.description.forEach(desc => text += `* ${desc}\n`);
      text += `\n`;
    });
  }

  if (data.education && data.education.length > 0) {
    text += `--- EDUCATION ---\n`;
    data.education.forEach(edu => {
      text += `${edu.degree}, ${edu.school} (${edu.year})\n`;
    });
    text += `\n`;
  }

  return text;
}

export async function POST(req: Request) {
  try {
    const { jdText, additionalContext } = await req.json();
    if (!jdText) {
      return NextResponse.json({ error: 'jdText is required' }, { status: 400 });
    }

    const profilePath = path.join(process.cwd(), 'data', 'master_profile.json');
    const profileData = fs.readFileSync(profilePath, 'utf8');

    const systemPrompt = `
You are an expert executive resume writer specializing in ATS-friendly formatting.
The candidate is a Producer/Creative Director and Vibe Coder targeting media production + AI workflow roles.

You will be given:
1. The Job Description.
2. The Candidate's Profile Data.
3. Additional Context (Answers to missing gaps).

Your task:
Write a highly tailored resume based on the provided Job Description. 
- Strongly prioritize their hybrid skills: Media Production + AI Workflows.
- Integrate the "Additional Context" seamlessly if provided.
- Do NOT make up false experience. Only reframe existing experience to match the JD terminology where accurate.
- Tone and Style: Write like a human being. Avoid dense, robotic buzzword salad. Use active, engaging, storytelling language that highlights impact. The text must remain ATS-parseable but sound like a real creative professional wrote it.

CRITICAL: Your ONLY output must be a valid JSON object matching this exact TypeScript interface:
{
  "fullName": string,
  "location": string,
  "phone": string,
  "email": string,
  "linkedin": string,
  "website": string,
  "profile": string,
  "professionalSkills": string, // Pipe separated
  "technicalSkills": string, // Pipe separated
  "experience": [
    {
      "id": string,
      "role": string,
      "company": string,
      "location": string,
      "startDate": string,
      "endDate": string,
      "description": string[] // Array of bullet points
    }
  ],
  "projects": [
    {
      "id": string,
      "name": string,
      "description": string
    }
  ],
  "education": [
    {
      "id": string,
      "degree": string,
      "school": string,
      "location": string,
      "year": string
    }
  ],
  "additionalInfo": {
    "languages": string,
    "portfolio": string,
    "showreel": string,
    "socials": string
  }
}
Do not include any other text, markdown formatting like \`\`\`, or conversational responses. ONLY valid JSON.
`;

    const userContent = `Job Description:\n${jdText}\n\nCandidate Profile:\n${profileData}\n\nAdditional Context:\n${JSON.stringify(additionalContext || [])}`;

    const rawJsonOutput = await generateWithFallback(systemPrompt, userContent, true);
    let resumeData: ResumeData;
    try {
      resumeData = JSON.parse(rawJsonOutput);
    } catch (e: any) {
      console.error("Failed to parse Gemini JSON:", rawJsonOutput);
      throw new Error("AI failed to output valid JSON for the resume.");
    }

    // 1. Generate HTML
    const htmlContent = generateResumeHtml(resumeData);

    // 2. Launch Puppeteer to render PDF
    const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--disable-setuid-sandbox'] });
    const page = await browser.newPage();

    // Critical: wait for networkidle0 so Tailwind CDN finishes downloading
    await page.setContent(htmlContent, { waitUntil: 'networkidle0' });

    // Emulate screen for true colors and layout
    await page.emulateMediaType('screen');

    const fileName = `resume_${Date.now()}.pdf`;
    const publicResumesDir = path.join(process.cwd(), 'public', 'resumes');
    const pdfFilePath = path.join(publicResumesDir, fileName);
    const relativePdfUrl = `/resumes/${fileName}`;

    // Save PDF with A4 sizing
    await page.pdf({
      path: pdfFilePath,
      format: 'A4',
      printBackground: true,
      margin: {
        top: '0mm',
        right: '0mm',
        bottom: '0mm',
        left: '0mm'
      }
    });

    await browser.close();

    // 3. Generate plain text equivalent for the UI
    const plainTextPreview = generatePlainTextPreview(resumeData);

    return NextResponse.json({
      resume: plainTextPreview,
      pdfPath: pdfFilePath,
      pdfUrl: relativePdfUrl
    });

  } catch (error: any) {
    console.error('Generate resume error:', error.message);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
