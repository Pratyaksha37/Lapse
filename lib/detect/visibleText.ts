// Reads only the visible terms text of a page.
//
// Privacy rule: content scripts skip input fields entirely. We never read
// `.value` of anything, and skip form controls, editable regions and hidden or
// collapsed content, so card numbers, UPI PINs, OTPs and CVVs are never seen.

const SKIP_TAGS = new Set([
  'SCRIPT',
  'STYLE',
  'NOSCRIPT',
  'TEMPLATE',
  'SVG',
  'CANVAS',
  'IFRAME',
  'INPUT',
  'TEXTAREA',
  'SELECT',
  'OPTION',
  'DATALIST',
  'OUTPUT',
  // Lapse's own banner, so it never detects itself.
  'LAPSE-BANNER',
]);

const BLOCK_TAGS = new Set([
  'P', 'DIV', 'SECTION', 'ARTICLE', 'HEADER', 'FOOTER', 'MAIN', 'ASIDE', 'NAV',
  'LI', 'UL', 'OL', 'TR', 'TABLE', 'TBODY', 'THEAD', 'H1', 'H2', 'H3', 'H4',
  'H5', 'H6', 'BR', 'DT', 'DD', 'DL', 'FORM', 'FIELDSET', 'LABEL', 'BUTTON',
  'SUMMARY', 'DETAILS', 'FIGCAPTION', 'BLOCKQUOTE', 'TD', 'TH',
]);

const MAX_CHARS = 30_000;

function isHidden(el: Element): boolean {
  if (el.hasAttribute('hidden')) return true;
  if (el.getAttribute('aria-hidden') === 'true') return true;
  if ((el as HTMLElement).isContentEditable || el.getAttribute('contenteditable') === 'true') {
    return true;
  }
  const view = el.ownerDocument?.defaultView;
  if (view && typeof view.getComputedStyle === 'function') {
    const style = view.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') return true;
  }
  return false;
}

/**
 * Returns the visible text under `root`, one block per line, whitespace collapsed.
 * Content inside a closed <details> (other than its <summary>) is treated as collapsed.
 */
export function visibleText(root: Node | null | undefined): string {
  if (!root) return '';
  const parts: string[] = [];
  let length = 0;

  const walk = (node: Node): void => {
    if (length > MAX_CHARS) return;
    if (node.nodeType === 3 /* TEXT_NODE */) {
      const text = node.textContent ?? '';
      if (text.trim()) {
        parts.push(text);
        length += text.length;
      }
      return;
    }
    if (node.nodeType !== 1 /* ELEMENT_NODE */ && node.nodeType !== 9 && node.nodeType !== 11) {
      return;
    }
    if (node.nodeType === 1) {
      const el = node as Element;
      const tag = el.tagName.toUpperCase();
      if (SKIP_TAGS.has(tag) || isHidden(el)) return;
      const block = BLOCK_TAGS.has(tag);
      if (block) parts.push('\n');
      if (tag === 'DETAILS' && !el.hasAttribute('open')) {
        const summary = el.querySelector(':scope > summary');
        if (summary) walk(summary);
      } else {
        for (const child of Array.from(el.childNodes)) walk(child);
      }
      if (block) parts.push('\n');
      return;
    }
    for (const child of Array.from(node.childNodes)) walk(child);
  };

  walk(root);
  return parts
    .join('')
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n')
    .slice(0, MAX_CHARS);
}
