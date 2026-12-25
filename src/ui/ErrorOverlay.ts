export class ErrorOverlay {
  private readonly root: HTMLElement;

  constructor(root: HTMLElement) {
    this.root = root;
  }

  show(title: string, message: string, recoverable: boolean): void {
    this.root.hidden = false;
    this.root.innerHTML = `
      <div class="error-card" role="alert">
        <p class="error-eyebrow">EVACUATION 15</p>
        <h1>${escapeHtml(title)}</h1>
        <p class="error-body">${escapeHtml(message)}</p>
        ${
          recoverable
            ? ''
            : '<button type="button" class="btn-amber" data-action="reload">Reload Page</button>'
        }
      </div>
    `;
    const reloadBtn = this.root.querySelector('[data-action="reload"]');
    reloadBtn?.addEventListener('click', () => window.location.reload());
  }

  hide(): void {
    this.root.hidden = true;
    this.root.innerHTML = '';
  }
}

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}
