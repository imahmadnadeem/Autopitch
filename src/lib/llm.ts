import { GoogleGenAI } from '@google/genai';
import { Groq } from 'groq-sdk';

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });

/**
 * 3-Tier 100% Free LLM Router
 * Tier 1: Gemini 2.5 Flash (Primary - High Capacity)
 * Tier 2: Groq Llama 3.3 70B (Fast Fallback - High Intelligence)
 * Tier 3: Groq Llama 3.1 8B Instant (Ultra-Safe Generous Quota)
 */
export async function generateWithFallback(systemPrompt: string, userPrompt: string, jsonMode: boolean = true): Promise<string> {
    try {
        // --- TIER 1: GEMINI ---
        const response = await ai.models.generateContent({
            model: 'gemini-2.5-flash',
            contents: [
                { role: 'user', parts: [{ text: systemPrompt + '\n\n' + userPrompt }] }
            ],
            config: jsonMode ? { responseMimeType: 'application/json' } : undefined
        });

        if (response.text) return response.text;
        throw new Error("Gemini returned an empty response");

    } catch (geminiError: any) {
        console.warn(`[LLM Router] Tier 1 (Gemini) failed: ${geminiError.message || geminiError.status}. Routing to Tier 2 (Groq Llama 3)...`);

        try {
            // --- TIER 2: GROQ ---
            const chatCompletion = await groq.chat.completions.create({
                messages: [
                    { role: "system", content: systemPrompt },
                    { role: "user", content: userPrompt }
                ],
                model: "llama-3.3-70b-versatile",
                temperature: 0.1,
            });

            const content = chatCompletion.choices[0]?.message?.content || "";
            if (!content) throw new Error("Groq returned empty content");

            const jsonMatch = content.match(/```(?:json)?\s*([\s\S]*?)\s*```/);
            if (jsonMode && jsonMatch) {
                return jsonMatch[1].trim();
            }
            return content;

        } catch (groqError: any) {
            console.warn(`[LLM Router] Tier 2 (Groq) failed: ${groqError.message || groqError.status}. Routing to Tier 3 (Groq 8B)...`);

            try {
                // --- TIER 3: GROQ 8B INSTANT ---
                const fallbackCompletion = await groq.chat.completions.create({
                    messages: [
                        { role: "system", content: systemPrompt },
                        { role: "user", content: userPrompt }
                    ],
                    model: "llama-3.1-8b-instant", // Generous fallback quota, highly stable
                    temperature: 0.1,
                });

                const content = fallbackCompletion.choices[0]?.message?.content || "";
                if (!content) throw new Error("Groq 8B Instant returned empty content");

                const fbJsonMatch = content.match(/```(?:json)?\s*([\s\S]*?)\s*```/);
                if (jsonMode && fbJsonMatch) {
                    return fbJsonMatch[1].trim();
                }
                return content;

            } catch (openAiError: any) {
                console.error(`[LLM Router] CRITICAL: Tier 3 (Groq 8B) failed: ${openAiError.message}. All tiers exhausted.`);
                throw new Error(`All LLM providers failed. Last Error: ${openAiError.message}`);
            }
        }
    }
}
