# Intelligent Test Plan Agent

Enter a Jira ticket and get back a draft test plan. The agent reads the ticket from Jira Cloud (read-only), fills in [TestPlan_Template.md](../02_Plan/Templete/TestPlan_Template.md) with an LLM (Groq.com or a local Ollama), and shows the result as Markdown.

Built from the design in [01_design/image.png](../01_design/image.png), with a system prompt written in the [RICEPOT framework](../02_Plan/Promot/RICEPOT_Framework.md) (see `src/prompt.js`).

## Run

```bash
npm install
npm start          # http://localhost:3001  (set PORT to change it)
```

## Configure

Either copy `.env.example` to `.env` (in this folder or any parent folder), or enter the values in the **Settings** page:

| Setting | .env key | Notes |
|---|---|---|
| Jira URL | `JIRA_BASE_URL` | `https://your-domain.atlassian.net` |
| Jira Email | `JIRA_EMAIL` | Atlassian account email |
| Jira Token | `JIRA_TOKEN` | https://id.atlassian.com/manage-profile/security/api-tokens |
| Groq API key | `GROQ_API_KEY` | https://console.groq.com/keys |
| Groq model | `GROQ_MODEL` | default `openai/gpt-oss-120b` |
| Ollama URL | `OLLAMA_URL` | default `http://localhost:11434` |
| Ollama model | `OLLAMA_MODEL` | default `llama3.1` |
| Provider | `LLM_PROVIDER` | `groq` or `ollama` |

Use **Test Connection**, **Test Local LLM** and **Test Groq.com** on the Settings page to check each one.

Settings typed in the browser stay in that tab only (sessionStorage) and are sent with each request. The server never stores them or sends secrets back to the browser.

## How it works

1. `POST /api/generate` with a ticket (`QA-123` or a `/browse/QA-123` URL).
2. The server fetches the issue (`/rest/api/3/issue/{key}`): summary, description, acceptance criteria, sprint, links, sub-tasks and other fields.
3. The RICEPOT system prompt, the template and the issue data go to the LLM with temperature 0 and a fixed seed.
4. The output is checked against the template's `##` sections. Missing or out-of-order sections show up as warnings.
5. You can copy the plan or download it as `TestPlan_<KEY>.md`.
