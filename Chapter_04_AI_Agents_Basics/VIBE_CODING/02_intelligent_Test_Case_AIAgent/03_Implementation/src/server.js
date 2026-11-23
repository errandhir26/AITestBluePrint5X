// Express server: JSON API + static UI on one port.
import fs from 'node:fs/promises';
import path from 'node:path';
import express from 'express';
import { APP_DIR, ENV_FILE, HttpError, PUBLIC_DIR, TEMPLATE_PATH, publicDefaults, resolveSettings } from './config.js';
import { fetchIssue, testJira } from './jira.js';
import { chat, testLlm } from './llm.js';
import { buildMessages, checkSections, cleanOutput } from './prompt.js';

const route = (fn) => async (req, res, next) => {
  try { res.json(await fn(req)); } catch (e) { next(e); }
};

const app = express();
app.use(express.json({ limit: '50kb' }));

app.get('/api/settings', route(async () => publicDefaults()));

app.post('/api/test/jira', route(async (req) => ({ message: await testJira(resolveSettings(req.body?.config)) })));

app.post('/api/test/llm', route(async (req) => {
  const target = req.body?.target === 'groq' ? 'groq' : 'ollama';
  return { message: await testLlm(resolveSettings(req.body?.config), target) };
}));

app.post('/api/generate', route(async (req) => {
  const s = resolveSettings(req.body?.config);
  const issue = await fetchIssue(s, req.body?.ticket);
  let template;
  try { template = await fs.readFile(TEMPLATE_PATH, 'utf8'); } catch {
    throw new HttpError(500, `Test plan template not found at ${TEMPLATE_PATH}.`);
  }
  const { text, model } = await chat(s, buildMessages(template, issue));
  const plan = cleanOutput(text);
  return {
    plan,
    warnings: checkSections(template, plan).map((h) => `Section missing or out of order: ${h}`),
    source: { key: issue.key, url: issue.url, summary: issue.summary, status: issue.status, issueType: issue.issueType },
    provider: s.provider,
    model,
    generatedAt: new Date().toISOString(),
  };
}));

app.use('/api', (_req, _res, next) => next(new HttpError(404, 'Unknown API route.')));

app.get('/vendor/marked.js', (_req, res) => res.sendFile(path.join(APP_DIR, 'node_modules/marked/lib/marked.umd.js')));
app.use(express.static(PUBLIC_DIR));

// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  const known = err instanceof HttpError || err.type === 'entity.parse.failed';
  if (!known) console.error('Unexpected error:', err);
  res.status(err.status || 500).json({ error: known ? err.message : 'Unexpected server error.' });
});

const port = Number(process.env.PORT) || 3001;
app.listen(port, () => {
  console.log(`Config:   ${ENV_FILE ? `loaded ${ENV_FILE} (values hidden)` : 'no .env found; enter values in Settings'}`);
  console.log(`Template: ${TEMPLATE_PATH}`);
  console.log(`Intelligent Test Plan Agent running at http://localhost:${port}`);
});
