// Read-only Jira Cloud client (REST API v3). Only GET requests are made.
import { HttpError } from './config.js';

const KEY_RE = /^[A-Z][A-Z0-9_]+-\d+$/;

// Accepts "QA-123", "qa-123" or a full browse URL like https://x.atlassian.net/browse/QA-123
export function parseIssueKey(raw) {
  const text = String(raw || '').trim();
  if (!text) throw new HttpError(400, 'Enter a Jira ticket, for example QA-123.');
  const fromUrl = text.match(/\/browse\/([A-Za-z][A-Za-z0-9_]+-\d+)/);
  const key = (fromUrl ? fromUrl[1] : text).toUpperCase();
  if (!KEY_RE.test(key)) throw new HttpError(400, `"${text}" is not a valid Jira ticket (expected PROJECT-123 or a /browse/ URL).`);
  return key;
}

async function jiraGet(s, apiPath) {
  const missing = [['URL', s.jiraBaseUrl], ['Email', s.jiraEmail], ['Token', s.jiraToken]].filter(([, v]) => !v).map(([n]) => n);
  if (missing.length) throw new HttpError(400, `Jira is not configured. Missing: ${missing.join(', ')}. Add them in Settings.`);
  const auth = Buffer.from(`${s.jiraEmail}:${s.jiraToken}`).toString('base64');
  let res;
  try {
    res = await fetch(`${s.jiraBaseUrl}${apiPath}`, {
      headers: { Authorization: `Basic ${auth}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(20000),
    });
  } catch {
    throw new HttpError(502, 'Could not reach Jira. Check the URL and your network.');
  }
  if (res.ok) return res.json();
  if (res.status === 401) throw new HttpError(401, 'Jira authentication failed. Check the email and API token.');
  if (res.status === 403) throw new HttpError(403, 'Jira denied access for this account.');
  if (res.status === 404) throw new HttpError(404, 'Not found in Jira, or the account cannot view it.');
  throw new HttpError(502, `Jira returned HTTP ${res.status}.`);
}

export async function testJira(s) {
  const me = await jiraGet(s, '/rest/api/3/myself');
  return `Connected to Jira as ${me.displayName || me.emailAddress || 'the configured account'}.`;
}

// Atlassian Document Format -> readable plain text.
function adfToText(node) {
  if (!node) return '';
  if (typeof node === 'string') return node;
  const kids = (node.content || []).map(adfToText);
  switch (node.type) {
    case 'text': return node.text || '';
    case 'hardBreak': return '\n';
    case 'mention': return node.attrs?.text || '';
    case 'inlineCard': return node.attrs?.url || '';
    case 'paragraph': return kids.join('') + '\n';
    case 'heading': return '#'.repeat(node.attrs?.level || 2) + ' ' + kids.join('') + '\n';
    case 'listItem': return '- ' + kids.join('').trim().replace(/\n/g, '\n  ') + '\n';
    case 'bulletList': case 'orderedList': return kids.join('') + '\n';
    case 'codeBlock': return '```\n' + kids.join('') + '\n```\n';
    case 'tableRow': return '| ' + kids.map((k) => k.trim().replace(/\n+/g, ' ')).join(' | ') + ' |\n';
    default: return kids.join('');
  }
}

const asText = (v) => {
  if (v == null || v === '') return '';
  if (typeof v === 'string') return v;
  if (typeof v === 'number') return String(v);
  if (v.type === 'doc') return adfToText(v).trim();
  if (Array.isArray(v)) return v.map(asText).filter(Boolean).join(', ');
  return v.value || v.name || v.displayName || '';
};

export async function fetchIssue(s, rawKey) {
  const key = parseIssueKey(rawKey);
  let data;
  try {
    data = await jiraGet(s, `/rest/api/3/issue/${encodeURIComponent(key)}?expand=names`);
  } catch (e) {
    if (e.status === 404) throw new HttpError(404, `Ticket ${key} was not found, or the account cannot view it.`);
    throw e;
  }
  const f = data.fields || {};
  const names = data.names || {};
  const byName = (re) => Object.keys(f).filter((id) => re.test(names[id] || '') && f[id] != null);

  return {
    key: data.key,
    url: `${s.jiraBaseUrl}/browse/${data.key}`,
    summary: f.summary || '',
    issueType: f.issuetype?.name || '',
    status: f.status?.name || '',
    priority: f.priority?.name || '',
    assignee: f.assignee?.displayName || '',
    labels: f.labels || [],
    components: (f.components || []).map((c) => c.name),
    fixVersions: (f.fixVersions || []).map((v) => v.name),
    parent: f.parent ? `${f.parent.key}: ${f.parent.fields?.summary || ''}` : '',
    description: asText(f.description),
    environment: asText(f.environment),
    acceptanceCriteria: byName(/acceptance criteria/i).map((id) => asText(f[id])).filter(Boolean).join('\n'),
    sprints: byName(/^sprint$/i).flatMap((id) => (Array.isArray(f[id]) ? f[id] : []))
      .map((sp) => [sp.name, sp.state, sp.startDate?.slice(0, 10), sp.endDate?.slice(0, 10)].filter(Boolean).join(' | ')),
    storyPoints: byName(/story point/i).map((id) => f[id]).find((v) => typeof v === 'number') ?? '',
    dueDate: f.duedate || '',
    subtasks: (f.subtasks || []).map((t) => `${t.key}: ${t.fields?.summary || ''}`),
    links: (f.issuelinks || []).map((l) => {
      const other = l.outwardIssue || l.inwardIssue;
      const rel = l.outwardIssue ? l.type?.outward : l.type?.inward;
      return other ? `${rel} ${other.key}: ${other.fields?.summary || ''}` : '';
    }).filter(Boolean),
  };
}
