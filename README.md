**CodePlayground** is an AI-integrated web IDE built entirely in the browser using **Next.js App Router**, **WebContainers**, **Monaco Editor**, and **local LLMs via Ollama**. It offers real-time code execution, an AI-powered chat assistant, and support for multiple tech stacks - all within a clean, intuitive interface designed for modern developers.

## Features

- **OAuth Authentication with NextAuth** – Enables login through Google and GitHub.
- **Modern UI** – Developed using TailwindCSS and ShadCN UI.
- **Dark/Light Theme** – Easily switch between dark and light modes.
- **Project Templates** – Provides templates for React, Next.js, Express, Hono, Vue, and Angular.
- **Custom File Explorer** – Supports creating, renaming, deleting, and managing files and folders.
- **Enhanced Monaco Editor** – Offers syntax highlighting, code formatting, keybindings, and AI-powered autocomplete.
- **AI Code Suggestions with Ollama** – Uses local models for code completion via `Ctrl + Space` or double `Enter`, with suggestions accepted using `Tab`.
- **WebContainers Integration** – Allows frontend and backend applications to run directly in the browser.
- **Integrated Terminal with xterm.js** – Provides a fully interactive terminal within the editor.
- **AI Chat Assistant** – Allows users to share files with AI for assistance with code, refactoring, and explanations.

---

##  Tech Stack

| Layer         | Technology                                   |
|---------------|----------------------------------------------|
| Framework     | Next.js 15 (App Router)                      |
| Styling       | TailwindCSS, ShadCN UI                       |
| Language      | TypeScript                                   |
| Auth          | NextAuth (Google + GitHub OAuth)             |
| Editor        | Monaco Editor                                |
| AI Suggestion | Ollama (LLMs running locally via Docker)     |
| Runtime       | WebContainers                                |
| Terminal      | xterm.js                                     |
| Database      | MongoDB (via DATABASE_URL)                   |

---

## Installation

### 1. Clone the repository
```bash
git clone https://github.com/prashant-pratap-singh/code-playground
```
### 2. Install Dependencies

```bash
npm install
```
### 3. Set up MongoDB
Ensure you have a MongoDB instance running.

### 4. Set Up Environment Variables

Create a `.env.local` file using the template:


Then, fill in your credentials:

```env
AUTH_SECRET=your_auth_secret
AUTH_GOOGLE_ID=your_google_client_id
AUTH_GOOGLE_SECRET=your_google_secret
AUTH_GITHUB_ID=your_github_client_id
AUTH_GITHUB_SECRET=your_github_secret
DATABASE_URL=your_mongodb_connection_string
NEXTAUTH_URL=http://localhost:3000
```

### 5. Initialize Prisma
```bash
npx prisma generate
npx prisma db push
```

### 6. Start Local Ollama Model for AI features

Make sure [Ollama](https://ollama.com/) and Docker are installed, then run:

```bash
ollama run codellama
```

Or use your preferred model that supports code generation.

### 7. Run the Development Server

```bash
npm run dev
```

Visit `http://localhost:3000` in your browser.

---

## 📁 Project Structure

```
.
├── app/                     # App Router-based pages & routes
├── components/              # UI components
├── editor/                 # Monaco, File Explorer, Terminal
├── lib/                     # Utility functions
├── public/                  # Static files (incl. thumbnail)
├── utils/                   # AI helpers, WebContainer logic
└── README.md       
```

---

## 📄 License

This project is licensed under the [MIT License](LICENSE).

---
© 2026 Prashant Pratap Singh. All rights reserved.
