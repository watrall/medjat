import { normalizeDOI } from './data.js';
import { request } from './crossref.js';

const OPENCITATIONS_API = 'https://api.opencitations.net/index/v2';

export async function getCitingDOIs(doi, options = {}) {
  const target = normalizeDOI(doi);
  if (!target) return { dois: [] };
  const response = await request(
    `${OPENCITATIONS_API}/citations/doi:${encodeURIComponent(target).replaceAll('%2F', '/')}`,
    { ...options, shared: false, service: 'OpenCitations' },
  );
  const rows = response.body;
  if (!Array.isArray(rows)) throw new Error('OpenCitations returned an unexpected response.');
  const found = new Map();
  for (const row of rows) {
    const citing = String(row?.citing || '')
      .split(/\s+/)
      .find((id) => id.startsWith('doi:'));
    const id = normalizeDOI(citing?.slice(4));
    if (id && id !== target && !found.has(id)) found.set(id, String(row.creation || ''));
  }
  return { dois: [...found.entries()].sort((a, b) => b[1].localeCompare(a[1])).map(([id]) => id) };
}

export async function getCitationCount(doi, options = {}) {
  const target = normalizeDOI(doi);
  if (!target) return 0;
  const response = await request(
    `${OPENCITATIONS_API}/citation-count/doi:${encodeURIComponent(target).replaceAll('%2F', '/')}`,
    { ...options, shared: false, service: 'OpenCitations' },
  );
  const count = Number(Array.isArray(response.body) ? response.body[0]?.count : NaN);
  if (!Number.isInteger(count) || count < 0)
    throw new Error('OpenCitations returned an unexpected response.');
  return count;
}
