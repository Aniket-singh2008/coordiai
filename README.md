# CoordiAI — AI-Powered Interdepartmental Coordination & Civic Intelligence Platform

CoordiAI connects disconnected municipal departments into a single dependency-aware civic governance workflow. When citizens submit infrastructure complaints in **English or Bengali (বাংলা)**, CoordiAI analyzes the report using **Google Gemini**, validates recommendations against an official department responsibility registry, routes the proposed workflow to an authorized **Administrator** for review and approval, enforces **Directed Acyclic Graph (DAG)** task dependencies across departments, detects SLA delays and bottlenecks automatically, and provides transparent public tracking.

## Architecture & Stack

- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Lucide icons, Recharts analytics, Leaflet + OpenStreetMap spatial mapping, custom interactive SVG DAG visualizer.
- **Backend**: Node.js + Express (`server.ts`) with Vite middleware in development and static serving in production.
- **AI Engine**: Server-side `@google/genai` SDK (`gemini-4-hydrogen`) with strict structured JSON `responseSchema`, bilingual English/Bengali extraction, optional multimodal image inspection, registry validation, and confidence-based manual review flagging.
- **Persistent Database**: SQLite (`node:sqlite` WAL mode stored at `data/coordiai.db`) with 9 normalized tables (`users`, `departments`, `complaints`, `ai_analyses`, `tasks`, `task_dependencies`, `activity_logs`, `notifications`, `complaint_attachments`).
- **Security & RBAC**: Server-side `scrypt` password hashing, HMAC-SHA256 bearer session tokens held strictly in memory, role-based middleware (`admin`, `officer`, `citizen`), path-confined file uploads, and sanitized public tracking queries that never expose private departmental notes.

## Environment Variables

Configure via `.env` or your hosting platform's Secrets panel (see `.env.example`):

| Variable | Description |
| --- | --- |
| `GEMINI_API_KEY` | Required server-side Google Gemini API key for real complaint analysis. |
| `COORDIAI_DB_PATH` | Optional SQLite database file path (defaults to `./data/coordiai.db`). |
| `ENABLE_DEMO_AUTH` | Defaults to `true` for demonstration role switching; set `false` in production. |
| `DEMO_ADMIN_PASSCODE` | Optional operator-defined admin passcode for credential login. |
| `SESSION_SECRET` | Optional HMAC signing secret (falls back to cryptographically random runtime key). |

## Setup & Running Locally

```bash
npm install
npm run dev
```

For production builds:

```bash
npm run build
NODE_ENV=production npm start
```

## End-to-End Competition Demonstration Walkthrough

1. **Submit Complaint (`/submit`)**: Click **Pipeline + Road (EN)** (or **পাইপ ও রাস্তা (বাংলা)**) to populate *"Water is leaking from an underground pipeline in our locality, and the road above it is damaged."* Pin a location on OpenStreetMap and submit.
2. **Live Gemini Analysis**: The server sends the complaint and official Department Responsibility Registry to Gemini and returns structured JSON identifying **Water Supply**, **Drainage**, and **Road Maintenance** with ordered tasks and DAG dependencies. Copy the generated Tracking ID.
3. **Administrator Approval (`/login` → Enter as Administrator)**: Open the newly submitted complaint in the **Admin Dashboard**. Review Gemini's confidence score, department reasoning, and proposed DAG; customize any step if desired; click **Approve AI Workflow & Dispatch Tasks**.
4. **Verify Dependency Blocking (`/login` → Switch to Road Maintenance Officer)**: Open the **Road Maintenance Dashboard**. Confirm the road restoration task is **Blocked** and displays the exact Water Supply prerequisite locking it (attempting to start it prematurely is blocked server-side).
5. **Complete Prerequisite & Automatic Unlock (`/login` → Switch to Water Supply Officer)**: Accept and complete the Water Supply inspection and pipeline repair tasks (optionally uploading supporting evidence). The DAG engine immediately unlocks downstream tasks and notifies the Road Maintenance department.
6. **Authorized Closure & Citizen Tracking**: Once all tasks are marked completed, the complaint transitions to **Pending Closure**. Sign in as **Administrator** to approve **Authorized Closure**, then enter the Tracking ID in `/track` to inspect the citizen-safe resolution timeline.
