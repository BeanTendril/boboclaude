// Find in the open chat (Dec 28, 2026): Ctrl+F. The highlights are CSS custom highlights, so the chat's own elements are
// never touched and a reply that is still streaming stays as it is. Ctrl+K and Ctrl+Shift+F search all chats.
(() => {
  const log = document.getElementById('log');
  let bar = null; let input; let count; let earlier; let found = []; let at = 0; let again = 0;

  // shortcut: a word split by formatting (half of it bold) is not found; join a block's text nodes if that ever matters
  function search(keep) {
    const q = input.value.toLowerCase(); found = [];
    if (q) {
      const walk = document.createTreeWalker(log, NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        const text = n.data.toLowerCase(); let i = text.indexOf(q);
        if (i < 0 || !n.parentElement.checkVisibility()) continue;
        for (; i >= 0; i = text.indexOf(q, i + q.length)) { const r = new Range(); r.setStart(n, i); r.setEnd(n, i + q.length); found.push(r); }
      }
    }
    at = keep ? Math.min(at, Math.max(0, found.length - 1)) : Math.max(0, found.length - 1); // the newest first, as you read a chat
    CSS.highlights.set('find', new Highlight(...found));
    earlier.hidden = !log.querySelector('.load-more');
    show(!keep);
  }
  function show(move) {
    const r = found[at];
    count.textContent = !input.value ? '' : r ? `${at + 1}/${found.length}` : 'No match';
    CSS.highlights.set('find-cur', new Highlight(...(r ? [r] : [])));
    if (!r || !move) return;
    r.startContainer.parentElement.scrollIntoView({ block: 'center' });
    const box = r.getBoundingClientRect(); const view = log.getBoundingClientRect(); // a long message: the word itself, not its block
    log.scrollTop += box.top - (view.top + view.height / 2);
  }
  const step = (d) => { if (found.length) { at = (at + d + found.length) % found.length; show(true); } };

  const watch = new MutationObserver(() => { clearTimeout(again); again = setTimeout(() => search(true), 200); });
  function close() { if (!bar || bar.hidden) return; bar.hidden = true; watch.disconnect(); clearTimeout(again); CSS.highlights.delete('find'); CSS.highlights.delete('find-cur'); }

  function open() {
    if (!bar) {
      const button = (text, label, click) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = text; b.title = label; b.setAttribute('aria-label', label); b.onclick = click; return b; };
      bar = document.createElement('div'); bar.id = 'findbar'; bar.setAttribute('role', 'search');
      input = document.createElement('input'); input.placeholder = 'Find in this chat'; input.setAttribute('aria-label', 'Find in this chat'); input.spellcheck = false;
      count = document.createElement('span'); count.setAttribute('aria-live', 'polite');
      earlier = button('Load earlier', 'Only what is loaded is searched: load earlier messages', () => log.querySelector('.load-more')?.click());
      bar.append(input, count, earlier, button('↑', 'Previous match (Shift+Enter)', () => step(-1)), button('↓', 'Next match (Enter)', () => step(1)), button('✕', 'Close (Esc)', close));
      input.oninput = () => search(false);
      bar.onkeydown = (e) => {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
        else if (e.key === 'Enter' && e.target === input) { e.preventDefault(); step(e.shiftKey ? 1 : -1); } // Enter goes up: towards older
      };
      document.body.append(bar);
    }
    bar.hidden = false;
    const r = log.getBoundingClientRect(); bar.style.top = `${r.top + 8}px`; bar.style.right = `${innerWidth - r.right + 16}px`;
    watch.observe(log, { childList: true, subtree: true, characterData: true });
    input.focus(); input.select(); search(false);
  }

  document.addEventListener('keydown', (e) => {
    if (!e.ctrlKey || e.shiftKey || e.altKey || (e.key !== 'f' && e.key !== 'F')) return;
    e.preventDefault();
    if (log.offsetParent && log.querySelector('.msg')) return open();
    const s = document.getElementById('search'); s.focus(); s.select(); // no chat on the screen: the search over all chats
  });
  // another chat was opened: the matches of the one before mean nothing there
  document.addEventListener('click', (e) => { if (e.target.closest('#chats .chat, #new')) close(); }, true);
})();
