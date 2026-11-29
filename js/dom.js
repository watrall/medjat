export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key.startsWith('on') && typeof value === 'function')
      node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value === true ? '' : String(value));
  }
  for (const child of children.flat(Infinity))
    if (child !== undefined && child !== null && child !== false)
      node.append(typeof child === 'number' ? String(child) : child);
  return node;
}
export function icon(name) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS(ns, 'use');
  use.setAttribute('href', `assets/icons.svg#${name}`);
  svg.append(use);
  return svg;
}
export function externalLink(label, href, attrs = {}) {
  return el('a', { href, target: '_blank', rel: 'noopener noreferrer', ...attrs }, label);
}
const ORCID_PREFIX = 'https://orcid.org/';
const ORCID_ICONS = {
  authenticated: 'assets/orcid/orcid-id.svg',
  unauthenticated: 'assets/orcid/orcid-id-unauthenticated.svg',
};
// A person's name followed by ORCID's iD icon, linked to their ORCID record. An iD that was not
// collected through ORCID's sign-in takes ORCID's unauthenticated (ring) icon. ORCID also suggests
// an "(unauthenticated)" suffix, which Medjat leaves out because it confused readers; the
// difference is spoken in the link's accessible name instead. The icons are 24px, or 16px where
// space is tight. The icon is bound to the last word of the name so a narrow line cannot strand
// it. Returns the plain name when there is no iD.
export function nameWithOrcid(person, { compact = false } = {}) {
  if (!person.orcid) return person.name;
  const authenticated = person.orcidAuthenticated === true;
  const size = compact ? 16 : 24;
  const cut = person.name.lastIndexOf(' ') + 1;
  return [
    person.name.slice(0, cut),
    el(
      'span',
      { class: `orcid-badge${compact ? ' is-compact' : ''}` },
      person.name.slice(cut),
      externalLink(
        el('img', {
          src: ORCID_ICONS[authenticated ? 'authenticated' : 'unauthenticated'],
          alt: 'ORCID iD',
          width: size,
          height: size,
          decoding: 'async',
        }),
        person.orcid,
        {
          class: 'orcid-link',
          'aria-label': `View ORCID record - ${person.orcid.slice(ORCID_PREFIX.length)} (${person.name})${authenticated ? '' : ', unauthenticated'}`,
        },
      ),
    ),
  ];
}
// A link-styled button that opens Search help, e.g. topic "limits:totals" for a section of the Limitations tab.
export function helpLink(topic) {
  return el(
    'button',
    { class: 'inline-help', type: 'button', 'data-help-open': topic },
    'Search help',
  );
}
export function emptyState(title, message, iconName = 'search') {
  return el(
    'div',
    { class: 'empty-state' },
    icon(iconName),
    el('h3', {}, title),
    el('p', {}, message),
  );
}
let toastTimer;
export function notify(message) {
  const toast = document.getElementById('toast');
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.hidden = true;
  }, 5000);
}
export function skeletons(count = 4) {
  return Array.from({ length: count }, () =>
    el(
      'li',
      { class: 'skeleton-row', 'aria-hidden': 'true' },
      Array.from({ length: 3 }, () => el('div', { class: 'skeleton-line' })),
    ),
  );
}
