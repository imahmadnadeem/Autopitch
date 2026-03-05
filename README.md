# AutoPitch

AutoPitch is a Next.js-based application designed for intelligent resume generation and automated job pitching. It leverages web scraping automation and a robust 3-Tier AI Language Model routing system to evaluate jobs, extract data, and generate tailored pitches and resumes.

## 🚀 Tech Stack

### Core Framework
*   **Framework:** [Next.js 16.1](https://nextjs.org/) (App Router)
*   **UI Library:** React 19
*   **Language:** TypeScript
*   **Styling:** Tailwind CSS v4
*   **Icons:** Lucide React

### AI & LLM Infrastructure (3-Tier Router)
AutoPitch utilizes a resilient, 100% free multi-tier LLM routing system built into `src/lib/llm.ts`:
*   **Tier 1 (Primary):** Google **Gemini 2.5 Flash** (via `@google/genai`) - High Capacity & Speed.
*   **Tier 2 (Fast Fallback):** Groq **Llama 3.3 70B Versatile** (via `groq-sdk`) - High Intelligence.
*   **Tier 3 (Ultra-Safe):** Groq **Llama 3.1 8B Instant** (via `groq-sdk`) - Generous Quota for maximum stability.

### Database
*   **Provider:** [Neon Serverless Postgres](https://neon.tech/) (`@neondatabase/serverless`)
*   **Connection:** Singleton `pg` Pool optimized for Next.js hot reloads and serverless environments (`src/lib/db.ts`).

### Automation & Scraping
*   **Browser Automation:** [Puppeteer](https://pptr.dev/) & `puppeteer-extra`
*   **Evasion:** `puppeteer-extra-plugin-stealth` (Bypasses bot detection during job board scraping)

### Testing
*   **End-to-End (E2E) Testing:** [Playwright](https://playwright.dev/) (`@playwright/test`)

---

## 🛠️ Getting Started

### Prerequisites
*   Node.js (v20+ recommended)
*   npm, yarn, pnpm, or bun
*   API Keys for Google Gemini, Groq, and a Neon Postgres Database URL.

### Installation & Setup

1.  **Clone the repository and install dependencies:**
    ```bash
    npm install
    # or
    yarn install
    ```

2.  **Environment Variables:**
    Copy `.env.example` to `.env` and fill in your keys:
    ```env
    DATABASE_URL="postgresql://user:password@endpoint.neon.tech/dbname?sslmode=require"
    GEMINI_API_KEY="your_gemini_api_key_here"
    GROQ_API_KEY="your_groq_api_key_here"
    ```

3.  **Run the Setup Script (Optional but recommended):**
    ```bash
    npm run setup
    ```

4.  **Start the Development Server:**
    ```bash
    npm run dev
    ```
    Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

---

## 💻 Available Scripts

*   `npm run dev` - Starts the Next.js development server.
*   `npm run build` - Builds the application for production.
*   `npm run start` - Starts the Next.js production server.
*   `npm run chrome` or `npm run start-chrome` - Runs the `./scripts/launch-chrome.sh` script (useful for remote-debugging-port 9222 Chrome instances for Auto-Submitter).
*   `npm run test:e2e` - Runs Playwright end-to-end tests.
*   `npm run test:e2e:ui` - Runs Playwright E2E tests with the interactive UI.
*   `npm run lint` - Runs ESLint.

---

## 📂 Project Structure

*   `src/app/` - Next.js App Router pages and API routes (e.g., `/api/generate-resume`, `/api/map-fields`).
*   `src/lib/` - Shared utilities, Database configuration (`db.ts`), and LLM routing (`llm.ts`).
*   `scripts/` - Shell scripts for environment setup and Chrome launcher.
*   `e2e/` - Playwright End-to-End test suites.
