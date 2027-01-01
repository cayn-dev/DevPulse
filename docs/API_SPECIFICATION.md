# DevPulse API specification

## Scope

The FastAPI backend serves the Windows desktop workspace and local development setup. The API is not the whole product surface: page navigation and most visual state live in the React frontend. Local project and agent-runtime routes require the desktop/local owner session; account and provider routes use the applicable DevPulse or GitHub session. Check the generated OpenAPI document at `/openapi.json` or `/docs` in a running local backend for request schemas and the current operation inventory.

Mutating routes use same-origin checks. Authentication and API responses are marked `no-store`. Provider credentials are never returned by status or list routes. The desktop database is SQLite; sensitive tokens stored by the backend are encrypted at rest using the configured key.

## Authentication and account

| Method | Route | Purpose | Access |
| --- | --- | --- | --- |
| `GET` | `/health` | Backend liveness | Public; does not validate integrations |
| `GET` | `/auth/status` | Report local/GitHub connection readiness | Local backend |
| `POST` | `/auth/desktop` | Establish a local desktop workspace session with the desktop nonce | Desktop loopback only |
| `POST` | `/auth/local` | Development-only local session | Local development only |
| `POST` | `/auth/token` | Connect an authorized GitHub token | Local workspace session |
| `GET` | `/auth/github/start` | Begin GitHub OAuth | Configured web OAuth |
| `GET` | `/auth/github/callback` | Validate the callback and establish GitHub session | GitHub OAuth callback |
| `POST` | `/auth/logout` | End GitHub workspace session | Session required |
| `DELETE` | `/auth/account` | Remove GitHub workspace account data | Session required |
| `POST` | `/auth/github/device` | Start GitHub device authorization | Local workspace |
| `POST` | `/auth/github/device/check` | Poll device authorization | Local workspace |
| `GET` | `/api/account` | DevPulse account and provider status | Workspace session |
| `PUT` | `/api/account/provider` | Save a local Supabase URL and publishable key | Local desktop workspace |
| `POST` | `/api/account/sign-up` | Create an email/password account | Workspace session |
| `POST` | `/api/account/sign-in` | Sign in with email/password | Workspace session |
| `POST` | `/api/account/resend` | Resend signup verification code | Workspace session |
| `POST` | `/api/account/verify` | Verify signup code or complete recovery | Workspace session |
| `POST` | `/api/account/recover` | Request password recovery email | Workspace session |
| `POST` | `/api/account/oauth` | Start enabled Google, GitHub, or Apple PKCE sign-in | Workspace session |
| `GET` | `/api/account/callback` | Finish a short-lived PKCE callback | OAuth callback |
| `PATCH` | `/api/account` | Update account display name | Signed in to DevPulse |
| `POST` | `/api/account/sign-out` | Revoke/remove the DevPulse account session | Workspace session |

DevPulse account sign-in is independent of GitHub repository access. Google, GitHub, and Apple appear as options only when enabled in Supabase; email flows require an active project and working SMTP configuration. Apple remains disabled unless configured by the account owner.

## GitHub workspace data

The base workspace API is under `/api`:

| Method | Route | Purpose |
| --- | --- | --- |
| `GET` | `/api/me` | Connected GitHub profile and freshness metadata |
| `GET` | `/api/overview` | Aggregates from synchronized repository records |
| `GET` | `/api/repositories` | Paginated, searchable and filterable repository list |
| `GET` | `/api/repositories/{owner}/{name}` | Repository detail |
| `POST` | `/api/sync` | Refresh authorized repository metadata |
| `GET` | `/api/activity` | Recent GitHub public activity available to the API |
| `GET` | `/api/explore` | Public repository search |
| `GET`, `POST` | `/api/collections` | List or create local collections |
| `PATCH`, `DELETE` | `/api/collections/{id}` | Rename or delete a collection |
| `PUT`, `DELETE` | `/api/collections/{id}/repositories/{github_id}` | Assign/remove a repository in a local collection |
| `GET` | `/api/collections/{id}/repositories` | List repositories in a collection |
| `PUT`, `DELETE` | `/api/favorites/{github_id}` | Add/remove a local favorite |
| `GET` | `/api/github/accounts` | List locally saved GitHub accounts |
| `POST` | `/api/github/accounts/{id}/activate` | Activate a saved account |
| `DELETE` | `/api/github/accounts/{id}` | Remove a saved account |
| `GET` | `/api/repo-tools/{owner}/{repo}/{kind}` | Read supported repository resources |
| `GET` | `/api/repo-tools/{owner}/{repo}/{kind}/{reference}` | Read a resource at a branch, tag, or commit |
| `POST` | `/api/repo-tools/{owner}/{repo}/issues` | Create an issue after explicit user action |

Repository and activity data follow GitHub's access scopes, rate limits, and retention limits. Local favorites and collections do not change GitHub state.

## Local projects and code

All routes below are under `/api/projects` and require the local desktop workspace owner:

| Methods | Paths | Purpose |
| --- | --- | --- |
| `GET`, `POST` | `/api/projects` | List projects or register/open a project |
| `GET`, `POST` | `/api/projects/{id}`, `/open` | Read project details or open a project |
| `GET` | `/api/projects/{id}/tree`, `/file`, `/search` | Browse, read, and search project files |
| `PUT`, `POST` | `/api/projects/{id}/file`, `/files` | Save a file or create project files/folders |
| `GET` | `/api/projects/{id}/git`, `/diff`, `/conflict` | Inspect Git state, changes, and conflicts |
| `POST` | `/api/projects/{id}/git` | Run a supported, validated Git operation |
| `GET` | `/api/projects/{id}/commits/{sha}` | Inspect a commit |
| `POST` | `/api/projects/{id}/terminal` | Execute a user-approved command scoped to the project |
| `POST` | `/api/projects/{id}/vscode` | Open the project in VS Code when installed |

File paths are resolved inside the registered project. Terminal commands can run project scripts and require an explicit user action.

## Coding agents and shared conversations

Routes are under `/api/runtime` and require the local desktop workspace owner. `provider` is `codex`, `claude`, or `cursor` where supported by the installed runtime.

| Methods | Paths | Purpose |
| --- | --- | --- |
| `GET` | `/providers`, `/activity`, `/approvals`, `/events` | Provider status, live activity, pending approvals, and server events |
| `POST` | `/{provider}/connect`, `/{provider}/login`, `/{provider}/disconnect` | Connect, sign in, or disconnect a local agent runtime |
| `GET`, `POST` | `/conversations` | List/create shared conversations |
| `GET`, `PATCH` | `/conversations/{id}` | Read or update a shared conversation |
| `POST` | `/conversations/{id}/switch` | Prepare an agent switch; context transfer requires confirmation |
| `POST` | `/conversations/{id}/messages` | Send a message to the selected provider |
| `POST` | `/conversations/{id}/devpulse-ai` | Add a DevPulse AI response to the shared conversation |
| `GET`, `POST` | `/{provider}/sessions` | List/create provider sessions |
| `GET`, `POST`, `PATCH` | `/{provider}/sessions/{id}` | Read, resume, or update a provider session |
| `POST` | `/{provider}/sessions/{id}/messages` | Send a message to a provider session |
| `POST` | `/{provider}/sessions/{id}/interrupt` | Interrupt a running provider session |
| `POST` | `/{provider}/sessions/{id}/archive` | Archive a provider session |
| `POST` | `/approvals/{id}` | Approve or reject a pending tool action |

Shared conversation history and provider-native session history are distinct. A switch request does not itself send context; the client must obtain the user's confirmation before setting `confirm_context` and sending recent transcript content to another provider.

## DevPulse AI

Routes are under `/api/ai` and require a workspace session. They cover provider connections and local model discovery, thread listing/creation/deletion, message generation, review of proposed issues/changes, and optional Cursor synchronization. A provider must be configured and available for generation; credentials are not embedded in the frontend or Windows installer.

## Vercel deployments

Routes are under `/api/vercel` and require a workspace session:

- `GET /status`, `PUT /connection`, and `DELETE /connection` inspect or manage a saved Vercel connection.
- `GET /projects`, `GET /projects/{project}/environment`, and `POST`/`PATCH`/`DELETE` on that environment route inspect or manage project environment variables. Secret values are not returned.
- `GET /deployments`, `GET /deployments/{deployment}`, and `GET /logs/{deployment}` read deployment records and logs.
- `POST /deployments`, `POST /deployments/{deployment}/redeploy`, and `POST /deployments/{deployment}/cancel` request confirmed deployment actions.

Write requests must carry the route's `confirm` value and pass the same-origin check. Provider permissions and project linkage still apply.

## Local tasks and automation

Routes under `/api/local-work` require the local desktop workspace owner. They provide diagnostics, GitHub verification, workflow CRUD and previews, workflow run history, explicit workflow runs, and local task CRUD. Workflow definitions do not create remote event subscriptions unless a supported remote integration is explicitly implemented.

## Errors and data handling

Errors use a short JSON `detail` message and an appropriate HTTP status. Common statuses include `400` invalid or unconfirmed action, `401` missing/expired authentication, `403` denied permission or origin, `404` resource absent from the current user's scope, `409` provider/runtime conflict, `422` invalid input, `429` rate limit, `502` unavailable upstream, and `503` missing server configuration. Validation output must not echo rejected secrets. Logs and error messages must redact provider tokens and secret environment values.

GitHub counts are computed from currently synchronized records; activity does not represent a complete commit history. Missing upstream fields remain unknown. API credentials and project configuration are environment-specific and must never be committed or shipped in desktop artifacts.
