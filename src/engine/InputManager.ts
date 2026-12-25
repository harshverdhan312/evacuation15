import type { EventBus } from '@/core/EventBus';
import type { Settings } from '@/core/Settings';
import type { Disposable } from '@/core/Types';

export type InputAction =
  | 'forward'
  | 'backward'
  | 'left'
  | 'right'
  | 'sprint'
  | 'crouch'
  | 'jump'
  | 'interact'
  | 'flashlight'
  | 'inventory';

export const DEFAULT_BINDINGS: Record<InputAction, readonly string[]> = {
  forward: ['KeyW', 'ArrowUp'],
  backward: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  sprint: ['ShiftLeft', 'ShiftRight'],
  crouch: ['KeyC', 'ControlLeft'],
  jump: ['Space'],
  interact: ['KeyE'],
  flashlight: ['KeyF'],
  inventory: ['Tab', 'KeyI'],
};

const PREVENT_DEFAULT_CODES = new Set([
  'Space',
  'Tab',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
]);

/**
 * Action-mapped keyboard + Pointer Lock mouse manager.
 * Drives lock state exclusively from `pointerlockchange` so Esc/alt-tab
 * transitions stay accurate across Chrome, Edge, Firefox, and Safari.
 */
export class InputManager implements Disposable {
  private readonly target: HTMLElement;
  private readonly bus: EventBus;
  private readonly settings: Settings;
  private readonly bindings: Record<InputAction, readonly string[]>;

  private readonly keysDown = new Set<string>();
  private readonly keysJustPressed = new Set<string>();
  private readonly keysJustReleased = new Set<string>();

  private mouseDeltaX = 0;
  private mouseDeltaY = 0;
  private pointerLocked = false;
  private readonly mouseScale = 0.0022;

  private readonly onKeyDownBound = (e: KeyboardEvent): void =>
    this.handleKeyDown(e);
  private readonly onKeyUpBound = (e: KeyboardEvent): void =>
    this.handleKeyUp(e);
  private readonly onMouseMoveBound = (e: MouseEvent): void =>
    this.handleMouseMove(e);
  private readonly onPointerLockChangeBound = (): void =>
    this.handlePointerLockChange();
  private readonly onPointerLockErrorBound = (): void =>
    this.handlePointerLockError();
  private readonly onBlurBound = (): void => this.clearAllKeys();

  constructor(
    target: HTMLElement,
    bus: EventBus,
    settings: Settings,
    bindings: Record<InputAction, readonly string[]> = DEFAULT_BINDINGS
  ) {
    this.target = target;
    this.bus = bus;
    this.settings = settings;
    this.bindings = bindings;

    window.addEventListener('keydown', this.onKeyDownBound);
    window.addEventListener('keyup', this.onKeyUpBound);
    window.addEventListener('mousemove', this.onMouseMoveBound);
    window.addEventListener('blur', this.onBlurBound);
    document.addEventListener(
      'pointerlockchange',
      this.onPointerLockChangeBound
    );
    document.addEventListener('pointerlockerror', this.onPointerLockErrorBound);
  }

  get isPointerLocked(): boolean {
    return this.pointerLocked;
  }

  requestPointerLock(): void {
    if (this.pointerLocked) return;
    try {
      const result = this.target.requestPointerLock() as unknown as
        | Promise<void>
        | undefined;
      if (result && typeof result.catch === 'function') {
        result.catch(() => {
          // Ignore browser cooldown rejection right after Esc exit.
        });
      }
    } catch {
      // Older browser or sandboxed iframe rejection.
    }
  }

  exitPointerLock(): void {
    if (document.pointerLockElement) {
      document.exitPointerLock();
    }
  }

  isPressed(action: InputAction): boolean {
    const codes = this.bindings[action];
    for (const code of codes) {
      if (this.keysDown.has(code)) return true;
    }
    return false;
  }

  justPressed(action: InputAction): boolean {
    const codes = this.bindings[action];
    for (const code of codes) {
      if (this.keysJustPressed.has(code)) return true;
    }
    return false;
  }

  justReleased(action: InputAction): boolean {
    const codes = this.bindings[action];
    for (const code of codes) {
      if (this.keysJustReleased.has(code)) return true;
    }
    return false;
  }

  consumeLookDelta(): { yawDelta: number; pitchDelta: number } {
    const sens = this.settings.current.mouseSensitivity * this.mouseScale;
    const ySign = this.settings.current.invertY ? -1 : 1;
    const yawDelta = -this.mouseDeltaX * sens;
    const pitchDelta = -this.mouseDeltaY * sens * ySign;
    this.mouseDeltaX = 0;
    this.mouseDeltaY = 0;
    return { yawDelta, pitchDelta };
  }

  /**
   * Call once at the end of every rendered frame after gameplay reads input.
   */
  endFrame(): void {
    this.keysJustPressed.clear();
    this.keysJustReleased.clear();
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (PREVENT_DEFAULT_CODES.has(e.code)) {
      e.preventDefault();
    }
    if (e.repeat) return;
    if (!this.keysDown.has(e.code)) {
      this.keysDown.add(e.code);
      this.keysJustPressed.add(e.code);
    }
  }

  private handleKeyUp(e: KeyboardEvent): void {
    if (this.keysDown.delete(e.code)) {
      this.keysJustReleased.add(e.code);
    }
  }

  private handleMouseMove(e: MouseEvent): void {
    if (!this.pointerLocked) return;
    // Clamp absurd single-frame spikes occasionally fired on pointer lock enter.
    const dx = Math.max(-180, Math.min(180, e.movementX));
    const dy = Math.max(-180, Math.min(180, e.movementY));
    this.mouseDeltaX += dx;
    this.mouseDeltaY += dy;
  }

  private handlePointerLockChange(): void {
    const nextLocked = document.pointerLockElement === this.target;
    if (nextLocked === this.pointerLocked) return;
    this.pointerLocked = nextLocked;
    if (!nextLocked) {
      this.clearAllKeys();
    }
    this.bus.emit('input:pointerLockChanged', { locked: nextLocked });
  }

  private handlePointerLockError(): void {
    // Cooldown errors are non-fatal; user can click again to resume.
  }

  private clearAllKeys(): void {
    this.keysDown.clear();
    this.keysJustPressed.clear();
    this.keysJustReleased.clear();
    this.mouseDeltaX = 0;
    this.mouseDeltaY = 0;
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKeyDownBound);
    window.removeEventListener('keyup', this.onKeyUpBound);
    window.removeEventListener('mousemove', this.onMouseMoveBound);
    window.removeEventListener('blur', this.onBlurBound);
    document.removeEventListener(
      'pointerlockchange',
      this.onPointerLockChangeBound
    );
    document.removeEventListener(
      'pointerlockerror',
      this.onPointerLockErrorBound
    );
  }
}
