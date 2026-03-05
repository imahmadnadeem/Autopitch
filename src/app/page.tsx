"use client";

import { useState, useRef, useEffect } from "react";
import { Send, Bot, User, Loader2, Play } from "lucide-react";

type Message = {
  id: string;
  sender: "bot" | "user";
  text: string;
  type?: "text" | "loader" | "resume" | "action" | "options";
  resumeContent?: string;
  pdfUrl?: string;
  actionParams?: { type: "submit" | "next_job"; url?: string; resume?: string; pdfPath?: string };
  options?: string[];
};

export default function Home() {
  const [messages, setMessages] = useState<Message[]>([
    {
      id: "1",
      sender: "bot",
      text: "Hello! I am your AutoPitch Agent. To begin, please paste a Job Description URL, or ask me to search for jobs (e.g., 'Find Producer or AI Production jobs').",
    },
  ]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);

  // State Machine for the flow
  const [stage, setStage] = useState<"awaiting_mode" | "hunting" | "awaiting_url" | "awaiting_answers" | "finished">("awaiting_mode");
  const [scrapedJd, setScrapedJd] = useState("");
  const [jobUrl, setJobUrl] = useState("");
  const [jobQueue, setJobQueue] = useState<string[]>([]);
  const [currentJobIndex, setCurrentJobIndex] = useState(0);
  const [gapQuestions, setGapQuestions] = useState<{ question: string; options: string[] }[]>([]);
  const [answers, setAnswers] = useState<{ question: string; answer: string }[]>([]);

  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Use a ref for the jobUrl so that deep async callbacks inside the chat flow
  // never accidentally read a stale React state closure.
  const jobUrlRef = useRef<string>("");

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  // Sync the ref whenever the state updates
  useEffect(() => {
    jobUrlRef.current = jobUrl;
  }, [jobUrl]);

  const addBotMessage = (text: string, type: Message["type"] = "text", extras?: Partial<Message>) => {
    setMessages((prev) => [...prev, { id: crypto.randomUUID(), sender: "bot", text, type, ...extras }]);
  };

  const addUserMessage = (text: string) => {
    setMessages((prev) => [...prev, { id: crypto.randomUUID(), sender: "user", text }]);
  };

  const handleSend = async () => {
    if (!input.trim() || loading) return;

    const userText = input.trim();
    addUserMessage(userText);
    setInput("");
    setLoading(true);

    try {
      // 1. Natural Language Intent Routing (Gemini)
      const intentRes = await fetch("/api/chat-intent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: userText, uiState: stage })
      });

      const intentData = await intentRes.json();

      if (!intentRes.ok) throw new Error(intentData.error || "Intent Router failed");

      // 2. Action based on Classified Intent
      switch (intentData.intent) {

        case "search_jobs":
          setStage("hunting");
          await searchForJobs(intentData.payload || userText);
          break;

        case "process_url":
          const targetUrl = intentData.payload || userText;
          setStage("awaiting_answers");
          setJobQueue([targetUrl]);
          setCurrentJobIndex(0);
          setJobUrl(targetUrl); // CRITICAL FIX: The URL was never actually saved to state when direct pasting!
          await processJD(targetUrl, [targetUrl], 0);
          break;

        case "reject_current_job":
          await proceedToNextJob(true);
          break;

        case "answer_question":
          if (stage === "awaiting_answers") {
            await processAnswer(intentData.payload || userText);
          } else {
            addBotMessage("I recorded your answer, but I'm not currently asking any questions. Paste a URL or search a job first!");
          }
          break;

        case "chit_chat":
        default:
          addBotMessage(intentData.payload || "I didn't quite catch that. Paste a URL or ask me to search for jobs.");
          break;
      }

    } catch (err: unknown) {
      if (err instanceof Error) {
        addBotMessage(`Error: ${err.message}`);
      }
    } finally {
      setLoading(false);
    }
  };

  const searchForJobs = async (query: string) => {
    try {
      addBotMessage("Launching stealth hunter... searching job boards...", "loader");
      const res = await fetch("/api/hunter", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query }),
      });
      const data = await res.json();

      setMessages((prev) => prev.filter((m) => m.type !== "loader"));

      if (!res.ok) throw new Error(data.error || "Failed to hunt for jobs");

      const jobsData = Array.isArray(data) ? data : (data.urls || []);
      if (jobsData.length === 0) {
        addBotMessage(`I couldn't find any clean job URLs for "${query}". Try adjusting your search.`);
        setStage("awaiting_mode");
        return;
      }

      // data should be an array of objects: { jobTitle, companyName, applicationUrl, ... }
      const validLinks = jobsData
        .map((j: any) => typeof j === 'string' ? j : j.applicationUrl)
        .filter((url: string) => url && url.trim() !== "");

      if (validLinks.length === 0) {
        addBotMessage(`I found jobs but couldn't extract valid application links. Try adjusting your search.`);
        setStage("awaiting_mode");
        return;
      }

      addBotMessage(`Hunter returned ${validLinks.length} potential jobs. Sifting through the first one now: ${validLinks[0]}`);

      // Adding to queue and auto-triggering the first hit
      setJobQueue(validLinks);
      setCurrentJobIndex(0);
      setJobUrl(validLinks[0]);
      await processJD(validLinks[0], validLinks, 0);

    } catch (error: any) {
      addBotMessage(`Hunt failed: ${error.message}`);
      setStage("awaiting_mode");
    }
  };

  const processJD = async (url: string, queue: string[] = [], index: number = 0) => {
    try {
      addBotMessage(`Scraping job description for ${url}...`, "loader");
      const scrapeRes = await fetch("/api/scrape", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });
      const scrapeData = await scrapeRes.json();

      setMessages((prev) => prev.filter((m) => m.type !== "loader"));

      if (!scrapeRes.ok || !scrapeData.text || scrapeData.text.trim() === "") {
        throw new Error(scrapeData.error || "Failed to scrape job description (Empty or blocked)");
      }
      setScrapedJd(scrapeData.text);

      addBotMessage("Evaluating against your criteria...", "loader");
      const evalRes = await fetch("/api/evaluate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jdText: scrapeData.text }),
      });
      const evalData = await evalRes.json();

      setMessages((prev) => prev.filter((m) => m.type !== "loader"));

      if (!evalRes.ok) {
        throw new Error(evalData.error || "Failed to evaluate job description");
      }

      if (!evalData.passes) {
        if (index + 1 < queue.length) {
          // Automatically try the next job
          addBotMessage(`❌ Job Rejected: ${evalData.reason}. Moving to option ${index + 2} of ${queue.length}...`);
          const nextUrl = queue[index + 1];
          setJobUrl(nextUrl);
          setCurrentJobIndex(index + 1);
          await processJD(nextUrl, queue, index + 1);
          return;
        } else {
          // Queue is finished
          addBotMessage(`❌ Job Rejected: ${evalData.reason}. Reached end of job queue. Try a different search.`);
          setStage("finished");
          return;
        }
      }

      addBotMessage(`✅ Job Accepted: ${evalData.reason}`);

      // Gap Analysis
      addBotMessage("Analyzing profile gaps against the JD...", "loader");
      const gapRes = await fetch("/api/analyze-gaps", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jdText: scrapeData.text }),
      });
      const gapData = await gapRes.json();

      setMessages((prev) => prev.filter((m) => m.type !== "loader"));

      if (gapData.gapsFound && gapData.questions.length > 0) {
        setGapQuestions(gapData.questions);
        setStage("awaiting_answers");

        const firstQ = gapData.questions[0];
        if (firstQ.options && firstQ.options.length > 0) {
          addBotMessage(firstQ.question, "options", { options: firstQ.options });
        } else {
          addBotMessage(firstQ.question);
        }
      } else {
        addBotMessage("No critical gaps found! Generating resume...");
        await generateFinalResume(url, scrapeData.text, []);
      }
    } catch (error: any) {
      setMessages((prev) => prev.filter((m) => m.type !== "loader"));
      if (index + 1 < queue.length) {
        addBotMessage(`⚠️ Job Skipped: ${error.message}. Moving to option ${index + 2} of ${queue.length}...`);
        const nextUrl = queue[index + 1];
        setJobUrl(nextUrl);
        setCurrentJobIndex(index + 1);
        await processJD(nextUrl, queue, index + 1);
      } else {
        addBotMessage(`⚠️ Queue Stopped: ${error.message}. Reached end of job queue.`);
        setStage("finished");
      }
    }
  };

  const processAnswer = async (answer: string) => {
    const currentQIndex = answers.length;
    if (currentQIndex >= gapQuestions.length) return;

    const currentQ = gapQuestions[currentQIndex];
    const newAnswers = [...answers, { question: currentQ.question, answer }];
    setAnswers(newAnswers);

    if (newAnswers.length < gapQuestions.length) {
      const nextQ = gapQuestions[newAnswers.length];
      if (nextQ.options && nextQ.options.length > 0) {
        addBotMessage(nextQ.question, "options", { options: nextQ.options });
      } else {
        addBotMessage(nextQ.question);
      }
    } else {
      setStage("finished");
      addBotMessage("Drafting tailored resume...", "loader");
      generateFinalResume(jobUrlRef.current, scrapedJd, newAnswers);
    }
  };

  const proceedToNextJob = async (isSkip: boolean = false) => {
    if (isSkip) {
      addBotMessage(`⏭️ User skipped. Moving to next job...`);
    } else {
      addBotMessage(`⏭️ Proceeding to next job...`);
    }

    if (currentJobIndex + 1 < jobQueue.length) {
      const nextUrl = jobQueue[currentJobIndex + 1];
      setJobUrl(nextUrl);
      setCurrentJobIndex(currentJobIndex + 1);
      await processJD(nextUrl, jobQueue, currentJobIndex + 1);
    } else {
      addBotMessage("Reached end of job queue. Try a different search.");
      setStage("finished");
    }
  };

  const generateFinalResume = async (url: string, jdText: string, additionalContext: { question: string; answer: string }[]) => {
    const res = await fetch("/api/generate-resume", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jdText, additionalContext }),
    });
    const data = await res.json();

    setMessages((prev) => prev.filter((m) => m.type !== "loader"));

    if (!res.ok) {
      addBotMessage(`Error generating resume: ${data.error}`);
      return;
    }

    addBotMessage("Here is your highly tailored, ATS-friendly resume:", "resume", {
      resumeContent: data.resume,
      pdfUrl: data.pdfUrl
    });
    setStage("finished");

    // Show Action Button using the explicitly passed URL
    addBotMessage("Ready to submit? Click below to launch the auto-submitter.", "action", {
      actionParams: { type: "submit", url: url, resume: data.resume, pdfPath: data.pdfPath }
    });
  };

  const submitApplication = async (url: string, resumeContent: string, pdfPath?: string) => {
    if (!url || !resumeContent) {
      addBotMessage("❌ Internal Error: Missing URL or Resume. The state may have reset. Please restart the process.");
      return;
    }

    addBotMessage("Launching stealth Auto-Submitter. The agent is mapping your profile to the form. You can minimize the browser window while it works, but keep it available in case it needs your help to pass a CAPTCHA or Login!", "text");
    try {
      const res = await fetch("/api/auto-submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url, resume: resumeContent, pdfPath }),
      });
      const data = await res.json();

      if (!res.ok) {
        addBotMessage(`❌ Launch Error: ${data.error || 'Unknown error'}`);
      } else {
        addBotMessage(`✅ ${data.message || 'Auto-submitter completed successfully.'}`, "text");
      }
    } catch (e: any) {
      addBotMessage(`❌ Error connecting to auto-submitter: ${e.message}`);
    } finally {
      // Regardless of success/fail/login wall, offer to proceed to next job if there are more
      if (currentJobIndex + 1 < jobQueue.length) {
        addBotMessage(`This job application process has concluded. Would you like to process the next job in your queue? (${currentJobIndex + 2} of ${jobQueue.length})`, "action", {
          actionParams: { type: "next_job" }
        });
      }
    }
  };

  const handleOptionClick = (optionText: string) => {
    addUserMessage(optionText);
    processAnswer(optionText);
  };

  return (
    <div className="flex flex-col h-screen bg-neutral-950 text-neutral-100 font-sans selection:bg-purple-500/30">
      {/* Header */}
      <header className="px-6 py-4 flex items-center justify-between border-b border-white/5 bg-white/5 backdrop-blur-md sticky top-0 z-10">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-full bg-gradient-to-br from-purple-500 to-indigo-600 flex items-center justify-center shadow-lg shadow-purple-500/20">
            <Bot size={22} className="text-white" />
          </div>
          <div>
            <h1 className="text-lg font-bold tracking-tight bg-gradient-to-r from-white to-white/60 bg-clip-text text-transparent">AutoPitch</h1>
            <p className="text-xs text-indigo-400 font-medium tracking-wide">AGENTIC PIPELINE ACTIVE</p>
          </div>
        </div>
      </header>

      {/* Chat Container */}
      <main className="flex-1 overflow-y-auto p-4 md:p-8 space-y-6">
        <div className="max-w-3xl mx-auto space-y-6">
          {messages.map((msg) => (
            <div key={msg.id} className={`flex gap-4 ${msg.sender === "user" ? "flex-row-reverse" : ""}`}>
              <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${msg.sender === "user" ? "bg-indigo-600" : "bg-neutral-800 border border-white/10"
                }`}>
                {msg.sender === "user" ? <User size={16} /> : <Bot size={16} className="text-indigo-400" />}
              </div>

              <div className={`max-w-[85%] rounded-2xl p-4 ${msg.sender === "user"
                ? "bg-indigo-600/90 text-white rounded-tr-none shadow-xl shadow-indigo-900/20"
                : "bg-white/5 border border-white/10 rounded-tl-none shadow-xl shadow-black/20"
                }`}>
                {msg.type === "loader" ? (
                  <div className="flex items-center gap-3 text-indigo-300">
                    <Loader2 size={16} className="animate-spin" />
                    <span className="text-sm font-medium animate-pulse">{msg.text}</span>
                  </div>
                ) : msg.type === "resume" ? (
                  <div className="space-y-3">
                    <p className="text-sm text-neutral-300 font-medium">{msg.text}</p>
                    {msg.pdfUrl && (
                      <a href={msg.pdfUrl} target="_blank" rel="noopener noreferrer" className="inline-block mt-2 text-sm text-indigo-400 hover:text-indigo-300 font-medium underline">
                        📄 View/Download ATS-Friendly PDF Resume
                      </a>
                    )}
                    <div className="bg-neutral-900 border border-white/5 rounded-xl p-5 text-sm font-mono text-neutral-400 whitespace-pre-wrap max-h-96 overflow-y-auto custom-scrollbar mt-2">
                      {msg.resumeContent}
                    </div>
                  </div>
                ) : msg.type === "action" ? (
                  <div className="space-y-4">
                    <p className="text-sm text-neutral-300">{msg.text}</p>
                    {msg.actionParams?.type === "submit" && (
                      <button
                        onClick={() => submitApplication(msg.actionParams!.url!, msg.actionParams!.resume!, msg.actionParams!.pdfPath)}
                        className="group relative flex items-center gap-2 bg-gradient-to-r from-emerald-500 to-teal-600 text-white px-6 py-3 rounded-full font-medium text-sm transition-all hover:shadow-[0_0_20px_rgba(16,185,129,0.3)] hover:scale-105 active:scale-95"
                      >
                        <Play size={16} className="fill-white" />
                        <span>Launch Auto-Submitter</span>
                      </button>
                    )}
                    {msg.actionParams?.type === "next_job" && (
                      <button
                        onClick={() => proceedToNextJob()}
                        className="group relative flex items-center gap-2 bg-gradient-to-r from-indigo-500 to-purple-600 text-white px-6 py-3 rounded-full font-medium text-sm transition-all hover:shadow-[0_0_20px_rgba(99,102,241,0.3)] hover:scale-105 active:scale-95"
                      >
                        <Play size={16} className="fill-white" />
                        <span>Process Next Job</span>
                      </button>
                    )}
                  </div>
                ) : msg.type === "options" ? (
                  <div className="space-y-4">
                    <p className="text-sm leading-relaxed text-neutral-200">{msg.text}</p>
                    <div className="flex flex-col gap-2 mt-2">
                      {msg.options?.map((opt, idx) => (
                        <button
                          key={idx}
                          onClick={() => handleOptionClick(opt)}
                          className="text-left bg-indigo-500/10 hover:bg-indigo-500/20 border border-indigo-500/30 rounded-xl px-4 py-3 text-sm text-indigo-100 transition-colors"
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <p className="text-sm leading-relaxed text-neutral-200">{msg.text}</p>
                )}
              </div>
            </div>
          ))}
          {loading && (
            <div className="flex gap-4">
              <div className="w-8 h-8 rounded-full bg-neutral-800 border border-white/10 flex items-center justify-center shrink-0">
                <Bot size={16} className="text-indigo-400 animate-pulse" />
              </div>
              <div className="bg-white/5 border border-white/10 rounded-2xl rounded-tl-none p-4 flex gap-1.5 items-center">
                <div className="w-2 h-2 rounded-full bg-indigo-500/50 animate-bounce" style={{ animationDelay: "0ms" }} />
                <div className="w-2 h-2 rounded-full bg-indigo-500/50 animate-bounce" style={{ animationDelay: "150ms" }} />
                <div className="w-2 h-2 rounded-full bg-indigo-500/50 animate-bounce" style={{ animationDelay: "300ms" }} />
              </div>
            </div>
          )}
          <div ref={messagesEndRef} className="h-4" />
        </div>
      </main >

      {/* Input Form */}
      < footer className="p-4 md:p-6 bg-gradient-to-t from-neutral-950 to-transparent sticky bottom-0" >
        <form
          onSubmit={(e) => { e.preventDefault(); handleSend(); }}
          className="max-w-3xl mx-auto relative group"
        >
          <div className="absolute inset-0 bg-gradient-to-r from-indigo-500 to-purple-500 rounded-full blur opacity-20 group-focus-within:opacity-40 transition-opacity" />
          <div className="relative flex items-center bg-neutral-900 border border-white/10 rounded-full overflow-hidden shadow-2xl">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={loading || stage === "finished"}
              placeholder={
                stage === "awaiting_url" ? "Paste job application URL here..."
                  : stage === "awaiting_answers" ? "Type your answer..."
                    : "Application Complete"
              }
              className="flex-1 bg-transparent border-none py-4 px-6 text-sm text-white placeholder-neutral-500 focus:outline-none disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={!input.trim() || loading || stage === "finished"}
              className="p-2 mr-2 bg-white/10 text-white rounded-full hover:bg-white/20 disabled:opacity-30 disabled:hover:bg-white/10 transition-colors"
            >
              <Send size={18} />
            </button>
          </div>
        </form>
      </footer >
    </div >
  );
}
