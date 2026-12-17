// --- Hand this to Claude ------------------------------------------------------
// "Ask Claude…" on the object menu, the text menu and the Insert palette. It
// writes a prompt that points Claude's Cider connector at ONE thing — the
// report's id and name, the page, the element id or slot key, a link that
// opens the editor on it — plus the person's request, and hands it over:
// copied to the clipboard, and opened in the Claude app with the box filled in
// or in a new chat on claude.ai to paste into. The prompt carries ids and the
// request ONLY, never the report's words: it travels in a URL, and the
// connector reads the words itself.
//
// Staff should not have to say "the third box on page 4"; the selection says it.

const ASK_STARTERS = {
  text: ['Shorten this to fit', 'Make this plainer', 'Check the numbers against the fact ledger',
         'Fix spelling and grammar', 'Suggest a clearer heading for this'],
  chart: ['Try a different chart type', 'Write a description for screen readers',
          'Check the numbers against the fact ledger', 'Make the labels easier to read'],
  table: ['Make this table easier to read', 'Check the numbers against the fact ledger',
          'Write a description for screen readers', 'Shorten the column headings'],
  image: ['Write a description for screen readers', 'Suggest a better size and place for this',
          'Check this picture is the right one for the page'],
  shape: ['Make this match the house style', 'Line this up with what is around it',
          'Suggest a colour that reads better'],
  page: ['Check this page', 'Tighten this page', 'Check every number on this page against the fact ledger',
         'Make this page easier to read'],
};
// A plain name for each kind, for the popover's heading ("Ask Claude about this chart").
const ASK_NOUN = { text: 'these words', chart: 'this chart', table: 'this table', image: 'this picture',
                   shape: 'this shape', page: 'this page' };

/** The sheet an element sits on, as the connector numbers pages (the number
 *  placed things are keyed by), falling back to its place in the order. */
function askPageOf(d, el) {
  const pg = el && el.closest && el.closest('section.page');
  if (!pg) return null;
  const n = pageNumOf(d, pg);
  if (n != null) return n;
  const all = [...d.querySelectorAll('section.page')];
  return all.indexOf(pg) + 1 || null;
}

/** What "this" is: the words open in a text field (or the host a text
 *  right-click names), else the one selected object, else the page in view.
 *  Returns ids only — { kind, el, slot, page, count }. */
function askTarget(hint = {}) {
  const d = $('out').contentDocument;
  if (hint.pageEl && d) return { kind: 'page', el: null, slot: null, page: askPageOf(d, hint.pageEl), count: 0 };
  let host = hint.host || null;
  if (!host && d && editing) {
    const ae = d.activeElement;
    if (ae && ae.isContentEditable) host = ae.closest('[data-slot], [data-el]') || ae;
  }
  if (host) {
    const slotEl = host.closest('[data-slot]');
    const slot = slotEl ? slotEl.dataset.slot : null;
    const owner = host.closest('[data-el], [data-shape]');
    const el = owner ? (owner.dataset.el || owner.dataset.shape) : null;
    return { kind: 'text', el, slot, page: askPageOf(d, host), count: 1 };
  }
  const ids = hint.id ? [hint.id] : [...selIds];
  if (ids.length && d) {
    const id = ids[0];
    const node = d.querySelector(`[data-el="${CSS.escape(id)}"], [data-shape="${CSS.escape(id)}"]`);
    let kind = 'shape', slot = null;
    if (chartOf(id)) kind = 'chart';
    else if (id.startsWith('table.') || tableOf(id)) kind = 'table';
    else if (boxOf(id)) kind = 'text';
    else if (shapeOf(id)) kind = 'shape';
    else if (node && (node.tagName === 'IMG' || node.classList.contains('ds-cropw') || node.querySelector('img'))) kind = 'image';
    else if (node && (node.matches('[data-slot]') || node.querySelector('[data-slot]'))) {
      kind = 'text';
      const s = node.matches('[data-slot]') ? node : node.querySelector('[data-slot]');
      slot = s.dataset.slot;
    }
    return { kind, el: id, slot, page: askPageOf(d, node), count: ids.length };
  }
  return { kind: 'page', el: null, slot: null, page: d ? visiblePageId() : null, count: 0 };
}

/** The report as the connector names it. On the hub the project id IS the
 *  hub's report id (the one list_reports gives); locally it is the project id,
 *  which the connector cannot reach. */
function askReport() {
  const id = PROJECT || (M && M.id) || '';
  const name = (REGISTRY && REGISTRY[PROJECT] && REGISTRY[PROJECT].name) || (M && M.name) || id;
  return { id, name, hub: onHub(), role: hubRole };
}

/** The editor link, in the connector's own open_in_editor shape
 *  (`edit.html?project=<id>&slot=<key>`), plus `el=` for an object the editor
 *  selects on opening (hubSlotFocus). */
function askLink(rep, t) {
  const u = new URL(location.origin + location.pathname);
  u.searchParams.set('project', rep.id);
  if (t.slot) u.searchParams.set('slot', t.slot);
  else if (t.el) u.searchParams.set('el', t.el);
  return u.href;
}

/** The prompt. Ids and the request only — see the banner. */
function askPrompt(request, t = askTarget(), rep = askReport()) {
  const what = t.kind === 'page' ? 'the page as a whole'
    : t.slot ? `the text with slot key \`${t.slot}\`` + (t.el && t.el !== t.slot ? ` (inside element \`${t.el}\`)` : '')
    : `the ${t.kind === 'text' ? 'text box' : t.kind} with element id \`${t.el}\``
      + (t.count > 1 ? ` (and the ${t.count - 1} other thing${t.count > 2 ? 's' : ''} selected with it)` : '');
  const L = [];
  L.push('I am working on a report in Cider, Hawaiʻi Appleseed’s report editor, and I would like your help with one part of it.');
  L.push('');
  L.push(`Report: “${rep.name}”` + (rep.hub ? ` (hub report id: \`${rep.id}\`)` : ` (local project id: \`${rep.id}\`)`));
  L.push(`Where: page ${t.page != null ? t.page : '?'}, ${what}`);
  L.push(`Open it: ${askLink(rep, t)}`);
  L.push('');
  L.push(`My request: ${request.trim()}`);
  L.push('');
  if (rep.hub) {
    const read = t.slot ? `read_report on \`${rep.id}\` (with \`find\`, or the slot key, to stay on this part)`
      : `read_report on \`${rep.id}\`` + (t.el ? ' with `measure: true` for the element’s box' : '');
    L.push(`How: use the Cider connector. Call ${read} first, and read its \`context\` before changing anything.`);
    // suggest_edit reaches slots only; a text box, chart, shape or page takes
    // a comment on its element id (the connector refuses a suggestion there).
    if (rep.role === 'viewer')
      L.push('I can only view this report, so do not change it directly. ' + (t.slot
        ? `Propose the change with suggest_edit on \`${t.slot}\` for an editor to accept.`
        : t.el ? `Propose it with comment_report (action start, on \`${t.el}\`), saying exactly what to change: suggest_edit reaches slot text only, not this.`
        : 'Propose it with comment_report (action start, on the report as a whole), saying what to change on this page.'));
    else
      L.push('Then make the change: edit_report for the words, arrange_report for size, place, colour or chart and table changes. Give every edit a `note` saying why, and run check_report when you are done.');
    L.push('Change only this part unless I asked for more, and tell me what you changed.');
  } else {
    L.push('How: this report is open in Cider on my own computer, not on the staff hub. The Cider connector reaches hub reports only, so if it cannot find this id, tell me what to change and I will make the change in the editor (or, in Claude Code, use the local editor’s POST /__pilot on this project).');
  }
  return L.join('\n');
}

/** Where the prompt goes. The Claude app's link is the documented one
 *  (support.claude.com, "Open Claude Desktop with a link": claude://claude.ai/new?q=
 *  fills the box and sends nothing, ~14,000 characters at most). claude.ai's own
 *  `/new?q=` SENDS the message as the page loads (seen 2026-12-16: Claude was
 *  already reading the report before anyone looked), so the web route opens an
 *  empty chat and the person pastes the request from the clipboard. */
const askClaudeUrl = (prompt, via = 'web') =>
  via === 'app' ? 'claude://claude.ai/new?q=' + encodeURIComponent(prompt) : 'https://claude.ai/new';

/** Opens one of those addresses while the click still counts as the person's.
 *  A claude:// link goes through an anchor (a pop-up window would be left
 *  blank); the web one in a new tab. Its own function so a spec can catch it. */
function askOpen(url) {
  if (url.startsWith('claude://')) {
    const a = document.createElement('a'); a.href = url; a.rel = 'noopener';
    document.body.appendChild(a); a.click(); a.remove();
  } else window.open(url, '_blank', 'noopener');
}

/** The route the person used last (app or web), so their own is first. */
const ASK_VIA_KEY = 'cider-ask-claude-via';
function askVia() { try { return localStorage.getItem(ASK_VIA_KEY) === 'web' ? 'web' : 'app'; } catch (e) { return 'app'; } }
function askViaKeep(via) { try { localStorage.setItem(ASK_VIA_KEY, via); } catch (e) { /* file: URL */ } }

async function askCopy(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch (e) { swallowed('askCopy', e); return false; }
}

/** The popover. `hint`: { host } from a text right-click, { id } from an
 *  object's. Resolves when it closes. */
function askClaude(hint = {}) {
  const t = askTarget(hint), rep = askReport();
  window.__dsLastAsk = null;
  return dsModal((dlg, done) => {
    dlg.classList.add('ask-claude');
    const form = document.createElement('form');
    form.method = 'dialog'; form.className = 'dsdlg-form';
    const h = document.createElement('p'); h.className = 'dsdlg-title';
    h.textContent = `Ask Claude about ${ASK_NOUN[t.kind] || 'this'}`;
    h.title = [t.slot && 'slot ' + t.slot, t.el && 'element ' + t.el, t.page != null && 'page ' + t.page].filter(Boolean).join(' · ');
    form.appendChild(h);
    const chips = document.createElement('div'); chips.className = 'ask-starters';
    const box = document.createElement('textarea');
    box.className = 'ask-q'; box.rows = 3; box.setAttribute('aria-label', 'What should Claude do?');
    box.placeholder = 'What should Claude do? Pick one below or write your own.';
    (ASK_STARTERS[t.kind] || ASK_STARTERS.page).forEach(s => {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = s;
      b.addEventListener('click', () => { box.value = s; box.focus(); sync(); });
      chips.appendChild(b);
    });
    form.appendChild(box); form.appendChild(chips);
    const note = document.createElement('p'); note.className = 'ask-note';
    note.textContent = rep.hub
      ? (rep.role === 'viewer'
        ? 'You can view this report, so Claude will suggest changes for an editor to accept. Claude gets the report’s name and where this is, not its words.'
        : 'Claude will use the Cider connector to make the change here. It gets the report’s name and where this is, not its words.')
      : 'This report is on your computer. Claude’s Cider connector reaches reports on the staff hub only, so Claude will tell you what to change instead.';
    form.appendChild(note);
    const how = document.createElement('p'); how.className = 'ask-note ask-how';
    how.textContent = 'The Claude app opens with the request typed in. claude.ai opens an empty chat: the request is on your clipboard, so paste it (⌘V).';
    form.appendChild(how);
    const btns = document.createElement('div'); btns.className = 'dsdlg-btns';
    const cancel = document.createElement('button'); cancel.type = 'button'; cancel.className = 'dsdlg-cancel'; cancel.textContent = 'Cancel';
    const copy = document.createElement('button'); copy.type = 'button'; copy.className = 'ask-copy'; copy.textContent = 'Copy prompt';
    copy.title = 'For Claude Desktop or Claude Code: paste it there';
    const via = askVia();
    const mk = (v) => {
      const b = document.createElement('button'); b.type = v === via ? 'submit' : 'button';
      b.className = 'ask-go' + (v === via ? ' dsdlg-ok' : ''); b.dataset.via = v;
      b.textContent = v === 'app' ? 'Open in the Claude app' : 'Open claude.ai';
      b.title = v === 'app' ? 'Opens a new chat in the Claude desktop app with the request filled in (it is on your clipboard too)'
        : 'Opens a new chat on claude.ai in a new tab and copies the request: paste it into the message box (⌘V)';
      return b;
    };
    const app = mk('app'), web = mk('web');
    btns.append(cancel, copy, ...(via === 'app' ? [web, app] : [app, web])); form.appendChild(btns);
    dlg.appendChild(form);
    const sync = () => { const on = !!box.value.trim(); copy.disabled = app.disabled = web.disabled = !on; };
    box.addEventListener('input', sync); sync();
    const prompt = () => { const p = askPrompt(box.value, t, rep); window.__dsLastAsk = p; return p; };
    cancel.addEventListener('click', () => done(null));
    copy.addEventListener('click', async () => {
      if (!box.value.trim()) return;
      const ok = await askCopy(prompt());
      tell(ok ? 'prompt copied — paste it into Claude Desktop or Claude Code' : 'could not reach the clipboard', { kind: ok ? undefined : 'error' });
      if (ok) done('copied');
    });
    const send = async v => {
      if (!box.value.trim()) return;
      const p = prompt();
      // Open first, while the click still counts as the person's: a pop-up
      // opened after an await is blocked. Neither route can tell us it worked
      // (noopener returns null; a claude:// link with no app does nothing), so
      // the clipboard always carries the request as well.
      askOpen(askClaudeUrl(p, v));
      askViaKeep(v);
      const copied = await askCopy(p);
      tell(v === 'app'
        ? 'opening the Claude app' + (copied ? ' — the request is on your clipboard too. Nothing opened? Try Open claude.ai' : '')
        : copied ? 'opened claude.ai — the request is on your clipboard: paste it into the message box (⌘V)'
          : 'opened claude.ai, but the request could not be copied: come back and use Copy prompt',
        v === 'web' && !copied ? { kind: 'error' } : undefined);
      done('opened');
    };
    app.addEventListener('click', e => { e.preventDefault(); send('app'); });
    web.addEventListener('click', e => { e.preventDefault(); send('web'); });
    form.addEventListener('submit', e => { e.preventDefault(); send(via); });
    setTimeout(() => box.focus(), 0);
  });
}
