import './ui/styles/main.css';
import { GameCore } from '@/core/GameCore';
import { detectCapabilities } from '@/engine/Capabilities';
import { ErrorOverlay } from '@/ui/ErrorOverlay';

function requireElement<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing required DOM node: #${id}`);
  return el as T;
}

async function bootstrap(): Promise<void> {
  const canvas = requireElement<HTMLCanvasElement>('game-canvas');
  const uiRoot = requireElement<HTMLElement>('ui-root');
  const errorRoot = requireElement<HTMLElement>('error-root');
  const errorOverlay = new ErrorOverlay(errorRoot);

  window.addEventListener('unhandledrejection', (event) => {
    console.error('[EVAC15] Unhandled rejection:', event.reason);
  });

  const capabilities = detectCapabilities();
  if (!capabilities.webgl2) {
    errorOverlay.show(
      'WebGL2 Unavailable',
      'EVACUATION 15 requires a desktop browser with WebGL2 enabled. Please update your browser or enable hardware acceleration.',
      false
    );
    return;
  }

  try {
    const core = new GameCore(canvas, uiRoot, errorOverlay, capabilities);
    window.addEventListener('beforeunload', () => core.dispose());
    await core.start();
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Unexpected startup error.';
    console.error('[EVAC15] Fatal boot error:', err);
    errorOverlay.show('Unable to Start Engine', message, false);
  }
}

void bootstrap();
