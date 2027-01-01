# DevPulse product requirements

## Product

DevPulse is a Windows desktop workspace for working on local software projects. A project brings its files, editor, Git state, agent conversations, tasks, repository connection, and deployment context together. DevPulse keeps one conversation transcript when a developer switches between connected coding agents, after asking before it sends that context to another provider.

The web preview is for exploring the interface. Local file access, terminal commands, desktop agent runtimes, and other computer-scoped operations require the desktop application and are not implied by a browser preview.

## Audience and user needs

- Independent developers and students who want one clear place to open projects and continue coding work.
- Developers who use more than one coding agent and want to carry selected conversation context between them.
- Maintainers who want to inspect repositories, changes, pull requests, issues, and deployment status from the project they are working on.

## Product principles

1. Keep project files on the user's computer and scope local operations to the selected project.
2. Show which provider or service performs an action and what permission it needs.
3. Ask before sending recent shared-chat context to a different agent and before consequential external writes.
4. Keep credentials out of the renderer, logs, release artifacts, and repository. Store tokens encrypted at rest where DevPulse persists them.
5. Show a clear unavailable or disconnected state when a provider, account service, or local runtime is unavailable; do not replace missing live data with demo data without labeling it.
6. Use a restrained OLED-black and white interface, clear hierarchy, keyboard support, responsive layouts, and reduced-motion behavior.

## Core product areas

### Project workspace

- Create/open a local project or clone a GitHub repository.
- Browse and search project files, edit and save text files, inspect Git status and diffs, and use supported Git operations.
- Run only project-scoped commands approved by the user. Commands can execute project scripts, so the interface must identify the project and command before execution.
- Keep project metadata and local agent state in the desktop workspace database.

### Shared AI workspace

- Connect supported local Codex, Claude Code, and Cursor agent runtimes when installed and authenticated.
- Start and resume provider sessions from a shared DevPulse conversation tied to a selected project.
- Keep a DevPulse transcript across agent switches. Provider-native session histories remain separate. Before a switch, show the recent context that will be sent and ask for confirmation.
- Show provider connection status, model and mode where available, session activity, tool approvals, and errors from the provider. Do not promise that a provider account subscription automatically grants API access.
- Offer DevPulse AI through explicitly configured local or API providers. Provider credentials remain in the appropriate local or server-side secret store.

### GitHub and Vercel

- Connect GitHub using the configured OAuth or supported personal-token path. Browse authorized repositories, branches, commits, pull requests, issues, and Actions data.
- Keep local favorites, collections, and tasks distinguishable from GitHub-owned state.
- Connect Vercel with a user-supplied token stored encrypted by the backend. Read projects, deployments, and build logs. Deployment, cancellation, redeployment, and environment-variable writes require confirmation and provider permissions.
- Report provider errors and missing configuration without inventing success.

### DevPulse account

- Provide email/password, email verification, password recovery, Google OAuth, and GitHub OAuth through the configured Supabase project.
- Apple sign-in is optional and remains disabled until its owner-provided Apple Developer credentials are configured.
- Account identity is separate from the local desktop workspace and from GitHub/Vercel integration credentials.
- Account sign-in is unavailable while the Supabase project is paused or its provider/email configuration is incomplete. Local project work should remain available.

### Tasks, automation, and deployments

- Organize local tasks by project, status, priority, and due date.
- Save explicit local workflow definitions, preview their effects, and record runs. A workflow must not imply a remote trigger or execute an external write unless that trigger and permission are actually implemented.
- Review deployment status, logs, project and branch context, and confirmed deployment actions.

## Release status and acceptance for v1.0

Version 0.5.0 is the latest published desktop version. Version 1.0 is a target, not a released or verified build. Before calling v1.0 stable, the release owner must verify the account providers against an active Supabase project, verify each supported agent runtime, exercise GitHub and Vercel actions against authorized test resources, complete a clean Windows install and upgrade, review the security model, and publish version-specific release notes and checksums. Direct EXE installers remain unsigned until a signing path or approved Store package is available. The Microsoft Store submission is a separate final release step.

## Success criteria

- A first-time user can distinguish local workspace access from DevPulse account sign-in and service integrations.
- Project open, file read/edit/save, search, Git status/diff, and confirmed commands work against a real local project in the desktop app.
- Each configured agent can connect, create or resume a session, send a prompt with the selected project, show status/errors, and request approval for gated tool actions.
- Switching agents retains one DevPulse transcript and requires explicit confirmation before context is sent to the next provider.
- GitHub and Vercel views use real authorized provider data when connected and show clear disconnected/unavailable states otherwise.
- Password, OAuth, email verification, and recovery flows are verified with the active account service and configured providers before being described as available.
- At common Windows display sizes, navigation and cards do not overlap; keyboard operation and reduced-motion preferences remain usable.
- A release is labeled stable only after its documented acceptance checks have passed and the published assets match the release checksums.

## Explicit constraints

- Codex, Claude Code, and Cursor runtime availability depends on the supported CLI/app being installed, signed in, and usable on the local computer.
- Each provider controls its own model access, rate limits, account plans, tool behavior, and session history.
- A browser preview cannot access local files or launch a local CLI.
- OAuth provider credentials, an active Supabase project, and email delivery configuration are managed outside the source repository.
- An unsigned Windows executable may still trigger SmartScreen or organizational application-control warnings even when its checksum is valid.
- Vercel write operations require provider authorization and explicit confirmation in DevPulse.
