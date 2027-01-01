<div align="center">

<img src="frontend/public/brand/tile.svg" width="96" alt="DevPulse logo">

# DevPulse

### Your development command center — code, AI agents, GitHub, tasks, and deployments in one workspace.

[![Windows](https://img.shields.io/badge/platform-Windows-171717?style=for-the-badge&logo=windows&logoColor=white)](https://github.com/cayn-dev/DevPulse/releases)
[![Desktop](https://img.shields.io/badge/app-Electron-404040?style=for-the-badge&logo=electron&logoColor=white)](#-technologies)
[![License](https://img.shields.io/badge/license-See%20repository-525252?style=for-the-badge)](#)

<a href="https://github.com/cayn-dev/DevPulse/releases/download/v0.5.0/DevPulse-Setup-0.5.0-x64.exe"><strong>Download for Windows</strong></a> · <a href="https://github.com/cayn-dev/DevPulse/releases"><strong>View releases</strong></a> · <a href="https://devpulse-gom240wwl-iacopoferrieri9-1139s-projects.vercel.app/"><strong>Try the latest web preview</strong></a>

<sub>Desktop version 0.5.0 · Windows x64</sub>

> **Windows:** the published installer is unsigned. SmartScreen or an organization’s Application Control policy may warn or block it. Do not disable antivirus to install it. Stable v1.0 has not been published; Microsoft Store distribution remains the final release step.

<br>

<img src="docs/images/workspace-0.5.png" alt="DevPulse workspace" width="100%">

</div>

<br>

## 🚀 What is DevPulse?

**DevPulse is an integrated desktop workspace for developers who want to move from idea to deployment without losing context.**

It brings local projects, AI coding agents, GitHub workflows, tasks, automation, and Vercel deployments into a focused, connected environment. Instead of scattering the work across multiple tools and browser tabs, DevPulse gives every project a central place for code, conversations, repository activity, and delivery.

The application combines a polished React and TypeScript interface with a local FastAPI backend. It runs on your Windows computer, keeps your workspace data close to you, and connects to GitHub, AI providers, and deployment services only through the integrations you choose to configure.

> Build locally. Collaborate with agents. Ship with confidence.

---

## ✨ One Workspace. A Complete Workflow.

<table>
<tr>
<td width="50%" valign="top">

### 🗂️ Projects & Code

Open a folder or clone a repository, explore files, edit code with Monaco Editor, inspect diffs, and jump into VS Code without leaving your workflow.

</td>
<td width="50%" valign="top">

### 🤖 Coding Agents

Connect Codex App Server, the official Claude Code CLI, or Cursor Agent CLI through ACP. Keep one DevPulse conversation across agents; DevPulse asks before passing recent chat context to the next provider. Each provider keeps its own native session.

</td>
</tr>
<tr>
<td width="50%" valign="top">

### 🧠 DevPulse AI

Ask questions about your workspace, use a local Ollama model or an API provider, review proposed changes, and confirm GitHub publishing from a guided interface.

</td>
<td width="50%" valign="top">

### 🔀 Git & GitHub

Manage commits and branches, inspect pull requests and issues, monitor GitHub Actions, and isolate work with Git worktrees.

</td>
</tr>
<tr>
<td width="50%" valign="top">

### ✅ Tasks & Automation

Organize work by status, priority, deadline, and project. Review history and start local workflows only after explicit confirmation.

</td>
<td width="50%" valign="top">

### ☁️ Deployment

Connect Vercel to inspect builds and logs, start or retry deployments, cancel active builds, and manage environment variables without revealing secret values.

</td>
</tr>
<tr>
<td width="50%" valign="top">

### ⚡ Fast Navigation

Jump anywhere with `Ctrl+K`, compress the sidebar, and stay in the consistent OLED-black workspace.

</td>
<td width="50%" valign="top">

### 🎛️ Your Interface

Tailor density and motion, keep your preferred layout, and move through project, agent, task, and deployment views with less friction.

</td>
</tr>
</table>

---

## 🧭 From Local Project to Deployment

```mermaid
flowchart LR
    A[Open or clone a project] --> B[Explore and edit code]
    B --> C{Choose your workflow}
    C --> D[DevPulse AI]
    C --> E[Codex]
    C --> F[Claude]
    C --> G[Cursor]
    D --> H[Review changes]
    E --> H
    F --> H
    G --> H
    H --> I[Commit and sync with GitHub]
    I --> J[Deploy with Vercel]
    J --> K[Monitor builds and logs]
```

1. **Open or create a project** and connect its repository when needed.
2. **Choose how to work:** edit in Monaco, continue in VS Code, or start an agent conversation.
3. **Review changes and repository state** before committing or publishing.
4. **Organize the remaining work** with tasks, priorities, deadlines, and automation history.
5. **Deploy through Vercel** and monitor build output directly from the workspace.

Integrations are optional. Local project and workspace features remain available without connecting every service.

---

## 🤝 Connected Tools

| Integration | What it enables |
|:--|:--|
| **GitHub** | Repository access, branches, commits, pull requests, issues, and GitHub Actions. |
| **Codex App Server** | Coding agent conversations and project-aware workflows. |
| **Claude Code CLI** | Use the official local account and CLI session in DevPulse. Restricted mode scopes file tools to the selected project; API-key chat is configured separately. |
| **Cursor Agent CLI + ACP** | Connect an installed Cursor Agent runtime and use its advertised models and sessions through ACP. On Windows, use the PowerShell installer in the [step-by-step guide](docs/AI_INTEGRATIONS.md). |
| **Ollama** | Run supported AI models locally for DevPulse AI. |
| **API providers** | Use compatible AI providers configured in the workspace. |
| **Vercel** | Inspect deployments and logs, start or retry builds, cancel active builds, and manage environment variables without revealing secrets. |
| **Shared agent chat** | Keep one DevPulse transcript across Codex, Claude Code and Cursor. Confirm before handing recent context to the next agent. DevPulse AI can also add a reviewed response to that transcript. |

Guides:

- [AI integrations and provider setup](docs/AI_INTEGRATIONS.md)
- [DevPulse account configuration](docs/ACCOUNTS.md)
- [Security and data protection](docs/SECURITY.md)

---

## 🔐 Local-first, Permission-aware

DevPulse keeps the backend and workspace data on your Windows computer. Credentials and integration settings are managed by the app, while secret environment variable values are intentionally not displayed in the interface.

Every external integration uses the permissions you configure. Before granting access, check the provider's requested scopes and account permissions. Agent history is not synchronized with provider apps; switching agents sends selected recent DevPulse chat context only after confirmation.

For implementation and security details, read [SECURITY.md](docs/SECURITY.md).

---

## 🌐 Try It in the Browser

[**Open DevPulse Web**](https://devpulse-gom240wwl-iacopoferrieri9-1139s-projects.vercel.app/)

This preview is protected by Vercel Deployment Protection and requires an authorized Vercel sign-in. It is not the production app.

The browser preview lets you explore the interface and chat experience. It includes an isolated example workspace with simulated local operations:

- No direct access to your computer's files
- A safe environment for exploring the product experience
- Easy installation as a web app from supported Chromium browsers
- Desktop DevPulse for the complete local and integration workflow

> The web preview is designed for discovery. The desktop application is the full development workspace.

---

## Current Release and Windows Distribution

The latest published desktop version is **0.5.0**. Stable **v1.0** is still in preparation.

- [Online Windows installer](https://github.com/cayn-dev/DevPulse/releases/download/v0.5.0/DevPulse-Setup-0.5.0-x64.exe)
- [Offline Windows installer](https://github.com/cayn-dev/DevPulse/releases/download/v0.5.0/DevPulse-Offline-0.5.0-x64.exe)
- [Portable ZIP](https://github.com/cayn-dev/DevPulse/releases/download/v0.5.0/DevPulse-Portable-0.5.0-x64.zip)
- [Release notes and checksums](https://github.com/cayn-dev/DevPulse/releases/tag/v0.5.0)

The published Windows files are unsigned. A checksum verifies file integrity; it does not establish publisher reputation or remove Windows warnings. Do not turn off antivirus or Windows security to run DevPulse.

Microsoft Store distribution is planned as the final release step. Reserve the app name in Partner Center and copy **Name**, **Publisher** and **PublisherDisplayName** from Product Identity into `DEVPULSE_STORE_NAME`, `DEVPULSE_STORE_PUBLISHER` and `DEVPULSE_STORE_DISPLAY_NAME`. Build with `npm run pack:desktop` and `npm run build:store`, then submit the package for certification. Microsoft signs an approved MSIX/AppX submission; no publisher certificate purchase is required. [Microsoft signing requirements](https://learn.microsoft.com/en-us/windows/apps/publish/faq/get-started-with-the-microsoft-store)

---

## 🛠️ Development

### Requirements

- Node.js 24
- npm
- Git
- Python 3.13
- Windows PowerShell for the commands below

### Run from Source

```powershell
py -3.13 -m venv backend/.venv
backend/.venv/Scripts/python.exe -m pip install -r backend/requirements.txt -r backend/requirements-desktop.txt
npm.cmd ci
npm.cmd --prefix frontend ci
npm.cmd run build:frontend
npm.cmd run desktop:dev
```

### Run the Web Interface

```powershell
.\start.ps1
```

Then open:

```text
http://127.0.0.1:5173/connect
```

Private values can be configured in `backend/.env` or through the application's integration settings.

### Tests and Build

```powershell
Push-Location backend
.venv/Scripts/python.exe -m pytest
Pop-Location
npm.cmd --prefix frontend run lint
npm.cmd run test:desktop
npm.cmd run desktop:dev -- --smoke-test
npm.cmd run build:desktop
```

---

## 🧰 Technologies

<div align="center">

| Interface | Desktop | Backend | Data |
|:--:|:--:|:--:|:--:|
| React | Electron | FastAPI | SQLite |
| TypeScript | Monaco Editor | SQLAlchemy | Alembic |
| Vite | Windows desktop shell | Python 3.13 | Local storage |

</div>

TypeScript and Python make up most of the repository, with JavaScript, CSS, HTML, NSIS, and PowerShell supporting the interface and Windows distribution.

---

## 📚 Documentation

- [Release history](CHANGELOG.md)
- [AI integrations and synchronization](docs/AI_INTEGRATIONS.md)
- [Accounts](docs/ACCOUNTS.md)
- [Security](docs/SECURITY.md)
- [Architecture](docs/ARCHITECTURE.md)
- [API specification](docs/API_SPECIFICATION.md)
- [Database](docs/DATABASE.md)
- [Roadmap](docs/ROADMAP.md)

---

<div align="center">

**DevPulse** — one pulse for the whole development flow.

<a href="https://github.com/cayn-dev/DevPulse/releases">Download</a> · <a href="https://devpulse-gom240wwl-iacopoferrieri9-1139s-projects.vercel.app/">Web Preview</a> · <a href="https://github.com/cayn-dev/DevPulse/issues">Report an Issue</a>

</div>
