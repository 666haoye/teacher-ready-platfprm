import './intro.css';

const coverUrl = new URL('./intro/gewu-doors.webp', document.baseURI).href;

export function installIntro(root, isHome) {
  const listeners = new AbortController();
  const arrival = document.documentElement.classList;
  let dismiss;

  function play(trigger) {
    if (dismiss || !isHome()) return;
    const dialog = document.createElement('dialog');
    if (typeof dialog.showModal !== 'function') {
      arrival.remove('gewu-arrival');
      return;
    }

    const session = new AbortController();
    const { signal } = session;
    const curtain = document.createElement('div');
    curtain.className = 'gewu-scene';
    curtain.setAttribute('aria-hidden', 'true');
    curtain.innerHTML = `
      <div class="gewu-floor"></div>
      <div class="gewu-frame">
        <div class="gewu-interior"></div>
        <div class="gewu-panel gewu-left"><i></i></div>
        <div class="gewu-panel gewu-right"><i></i></div>
        <div class="gewu-seam"></div>
      </div>
      <div class="gewu-rays"></div>
      <div class="gewu-bloom"></div>
      <div class="gewu-dust"></div>`;
    const dust = curtain.querySelector('.gewu-dust');
    for (let i = 0; i < 12; i++) {
      const mote = document.createElement('i');
      mote.style.setProperty('--x', `${(i % 2 ? 1 : -1) * (6 + (i * 7) % 26)}vw`);
      mote.style.setProperty('--y', `${(i * 13) % 66 - 33}vh`);
      mote.style.setProperty('--delay', `${i * 48}ms`);
      dust.append(mote);
    }
    const skip = document.createElement('button');
    skip.type = 'button';
    skip.className = 'gewu-skip';
    skip.textContent = '跳过开场';
    dialog.className = 'gewu-intro';
    dialog.setAttribute('aria-label', '格物 · 开启知识宝库');
    dialog.append(curtain, skip);
    document.body.append(dialog);
    dialog.showModal();
    document.documentElement.classList.add('gewu-playing');
    arrival.remove('gewu-arrival');

    let timer;
    const finish = () => {
      clearTimeout(timer);
      session.abort();
      dialog.close();
      dialog.remove();
      document.documentElement.classList.remove('gewu-playing');
      dismiss = null;
      if (trigger?.isConnected && isHome()) trigger.focus({ preventScroll: true });
    };
    dismiss = finish;
    skip.addEventListener('click', finish, { signal });
    dialog.addEventListener('cancel', (event) => { event.preventDefault(); finish(); }, { signal });
    window.addEventListener('popstate', finish, { signal });
    window.addEventListener('pagehide', finish, { signal });
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const reduced = motion.matches;
    motion.addEventListener('change', () => {
      if (motion.matches !== reduced) finish();
    }, { signal });
    dialog.addEventListener('animationend', (event) => {
      if (event.target === dialog) finish();
    }, { signal });

    const cover = new Image();
    cover.src = coverUrl;
    // If artwork cannot load, release the real page and its controls.
    timer = window.setTimeout(finish, 3500);
    cover.decode().then(() => {
      if (signal.aborted) return;
      if (!isHome()) { finish(); return; }
      const ratio = cover.naturalWidth / cover.naturalHeight;
      dialog.style.setProperty('--cover-ratio', String(ratio));
      dialog.style.setProperty('--cover-width-by-height', `${ratio * 74}vh`);
      dialog.style.setProperty('--cover', `url("${coverUrl}")`);
      dialog.classList.add('is-running');
      clearTimeout(timer);
      timer = window.setTimeout(finish, reduced ? 1600 : 6300);
    }).catch(() => { if (!signal.aborted) finish(); });
    // A skip during decoding also counts as having seen this visit's intro.
    try { sessionStorage.setItem('gewu.intro.seen', '1'); } catch { /* optional */ }
  }

  root.addEventListener('click', (event) => {
    const trigger = event.target.closest('[data-replay-intro]');
    if (trigger) play(trigger);
  }, { signal: listeners.signal });
  if (arrival.contains('gewu-arrival') && isHome()) play(null);
  else arrival.remove('gewu-arrival');
  return () => { listeners.abort(); dismiss?.(); };
}
