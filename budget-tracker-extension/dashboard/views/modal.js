// Small shared modal helper used by every dashboard view. Keeps a single
// backdrop convention (fade + scale-in, Escape/backdrop-click to dismiss)
// so views don't each reimplement open/close transitions.

const MODAL_ROOT = () => document.getElementById('modal-root');
const CLOSE_DELAY_MS = 180; // matches --dur-base in shared/theme.css

export function openModal({ title, body, primaryLabel, onPrimary, secondaryLabel, onSecondary, onClose, hideFooter = false }) {
  const root = MODAL_ROOT();
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.innerHTML = `
    <div class="modal" role="dialog" aria-modal="true">
      <div class="modal-header">
        <h3 class="modal-title"></h3>
        <button class="btn btn-ghost btn-icon" id="modal-close-x">✕</button>
      </div>
      <div class="modal-body"></div>
      ${hideFooter ? '' : '<div class="modal-footer"></div>'}
    </div>
  `;
  backdrop.querySelector('.modal-title').textContent = title;
  const bodyEl = backdrop.querySelector('.modal-body');
  if (typeof body === 'string') bodyEl.innerHTML = body;
  else if (body instanceof Node) bodyEl.appendChild(body);

  const footer = backdrop.querySelector('.modal-footer');
  if (footer) {
    if (secondaryLabel) {
      const secBtn = document.createElement('button');
      secBtn.className = 'btn btn-danger';
      secBtn.textContent = secondaryLabel;
      secBtn.addEventListener('click', async () => {
        const result = await onSecondary?.();
        if (result !== false) close();
      });
      footer.appendChild(secBtn);
    }
    const cancelBtn = document.createElement('button');
    cancelBtn.className = 'btn btn-ghost';
    cancelBtn.textContent = 'Cancel';
    cancelBtn.addEventListener('click', () => close());
    footer.appendChild(cancelBtn);

    if (primaryLabel) {
      const primaryBtn = document.createElement('button');
      primaryBtn.className = 'btn btn-primary';
      primaryBtn.textContent = primaryLabel;
      primaryBtn.addEventListener('click', async () => {
        const result = await onPrimary?.();
        if (result !== false) close();
      });
      footer.appendChild(primaryBtn);
    }
  }

  root.appendChild(backdrop);
  requestAnimationFrame(() => backdrop.classList.add('open'));

  function close() {
    backdrop.classList.remove('open');
    document.removeEventListener('keydown', onKeydown);
    setTimeout(() => backdrop.remove(), CLOSE_DELAY_MS);
    onClose?.();
  }

  function onKeydown(e) {
    if (e.key === 'Escape') close();
  }
  document.addEventListener('keydown', onKeydown);

  backdrop.querySelector('#modal-close-x').addEventListener('click', () => close());
  backdrop.addEventListener('click', (e) => { if (e.target === backdrop) close(); });

  return { close, backdrop, bodyEl };
}

export function closeModal() {
  const root = MODAL_ROOT();
  root.querySelectorAll('.modal-backdrop').forEach((b) => b.remove());
}
