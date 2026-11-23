// Server defaults come from the nearest .env file (this folder or any parent).
// Each request may override them with the user's own Settings; nothing is stored server-side.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

const here = path.dirname(fileURLToPath(import.meta.url));
export const APP_DIR = path.resolve(here, '..');
export const PUBLIC_DIR = path.join(here, 'public');
export const TEMPLATE_PATH = process.env.TEMPLATE_PATH
  || path.resolve(APP_DIR, '../02_Plan/Templete/TestPlan_Template.md');

function findEnvFile(dir) {
  for (;;) {
    const file = path.join(dir, '.env');
    if (fs.existsSync(file)) return file;
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

export const ENV_FILE = process.env.ENV_FILE || findEnvFile(APP_DIR);
if (ENV_FILE) process.loadEnvFile(ENV_FILE);

const trimUrl = (u) => (u || '').trim().replace(/\/+$/, '');
const env = process.env;

export const defaults = Object.freeze({
  jiraBaseUrl: trimUrl(env.JIRA_BASE_URL || env.JIRA_URL),
  jiraEmail: env.JIRA_EMAIL || '',
  jiraToken: env.JIRA_TOKEN || env.JIRA_API_TOKEN || '',
  groqApiKey: env.GROQ_API_KEY || '',
  groqModel: env.GROQ_MODEL || 'openai/gpt-oss-120b',
  ollamaUrl: trimUrl(env.OLLAMA_URL || 'http://localhost:11434'),
  ollamaModel: env.OLLAMA_MODEL || 'llama3.1',
  provider: env.LLM_PROVIDER || (env.GROQ_API_KEY ? 'groq' : 'ollama'),
});

// Merge the user's Settings (non-blank fields win) over the server defaults.
export function resolveSettings(input = {}) {
  const v = (k) => (typeof input?.[k] === 'string' ? input[k].trim() : '');
  const s = { ...defaults };
  for (const k of ['jiraEmail', 'jiraToken', 'groqApiKey', 'groqModel', 'ollamaModel']) if (v(k)) s[k] = v(k);
  for (const k of ['jiraBaseUrl', 'ollamaUrl']) if (v(k)) s[k] = trimUrl(v(k));
  if (['groq', 'ollama'].includes(v('provider'))) s.provider = v('provider');
  if (s.jiraBaseUrl && !/^https?:\/\//i.test(s.jiraBaseUrl)) throw new HttpError(400, 'Jira URL must start with https://');
  return s;
}

const mask = (e) => (e ? e.replace(/^(.).*(@.*)$/, '$1***$2') : '');

// What the browser may see about the server defaults: no secrets.
export function publicDefaults() {
  return {
    envFile: Boolean(ENV_FILE),
    jiraBaseUrl: defaults.jiraBaseUrl,
    jiraEmailHint: mask(defaults.jiraEmail),
    jiraTokenSet: Boolean(defaults.jiraToken),
    groqApiKeySet: Boolean(defaults.groqApiKey),
    groqModel: defaults.groqModel,
    ollamaUrl: defaults.ollamaUrl,
    ollamaModel: defaults.ollamaModel,
    provider: defaults.provider,
  };
}
