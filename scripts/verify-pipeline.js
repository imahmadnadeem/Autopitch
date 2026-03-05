const fs = require('fs');

async function testPipeline() {
    console.log("1. Simulating Job Scrape & Evaluation...");
    // Use a dummy job
    const jdText = "We are looking for a Senior Software Engineer with Node.js and React experience.";
    const url = "https://example-job.com";

    console.log("2. Generating Resume...");
    const resReq = await fetch("http://localhost:3000/api/generate-resume", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jdText, additionalContext: [] })
    });
    const resData = await resReq.json();

    console.log("Resume API Response Code:", resReq.status);
    console.log("Resume Data Keys:", Object.keys(resData));

    if (!resData.resume) {
        console.error("FATAL: The generate-resume API did NOT return a 'resume' field!");
        console.log("Full response:", resData);
        return;
    }

    console.log("Resume successfully generated. Length:", resData.resume.length);

    console.log("3. Passing to Auto-Submit API...");
    const submitReq = await fetch("http://localhost:3000/api/auto-submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            url: url,
            resume: resData.resume,
            pdfPath: resData.pdfPath
        })
    });

    const submitData = await submitReq.json();
    console.log("Submit API Response Code:", submitReq.status);
    console.log("Submit Data:", submitData);
}

testPipeline().catch(console.error);
