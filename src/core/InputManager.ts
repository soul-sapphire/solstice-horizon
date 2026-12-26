export type GameAction =
  | 'jump'
  | 'dodge'
  | 'skill'
  | 'burst'
  | 'interact'
  | 'attackTap'
  | 'chargedAttack'
  | 'party1'
  | 'party2'
  | 'party3'
  | 'party4'
  | 'toggleTime'
  | 'toggleQuality'
  | 'toggleHelp';

export class InputManager {
  private readonly keysDown = new Set<string>();
  private readonly actionsQueued = new Set<GameAction>();

  private mouseDeltaX = 0;
  private mouseDeltaY = 0;
  private wheelDelta = 0;
  private pointerLocked = false;
  private draggingLook = false;
  private lastPointerX = 0;
  private lastPointerY = 0;

  private attackHeld = false;
  private attackHoldTimer = 0;
  private chargedTriggeredThisHold = false;
  private readonly chargeThresholdSeconds = 0.38;

  private readonly targetElement: HTMLElement;
  private onPointerLockChangeCallback?: (locked: boolean) => void;

  constructor(targetElement: HTMLElement) {
    this.targetElement = targetElement;
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleWindowBlur);
    document.addEventListener('pointerlockchange', this.handlePointerLockChange);
    document.addEventListener('mousemove', this.handleMouseMove);
    this.targetElement.addEventListener('mousedown', this.handleMouseDown);
    window.addEventListener('mouseup', this.handleMouseUp);
    this.targetElement.addEventListener('wheel', this.handleWheel, { passive: true });
    this.targetElement.addEventListener('contextmenu', this.handleContextMenu);
  }

  onPointerLockChange(cb: (locked: boolean) => void): void {
    this.onPointerLockChangeCallback = cb;
  }

  requestPointerLock(): void {
    if (document.pointerLockElement !== this.targetElement) {
      this.targetElement.requestPointerLock?.();
    }
  }

  isPointerLocked(): boolean {
    return this.pointerLocked;
  }

  isKeyDown(code: string): boolean {
    return this.keysDown.has(code);
  }

  isSprintHeld(): boolean {
    return this.keysDown.has('ShiftLeft') || this.keysDown.has('ShiftRight');
  }

  isChargingAttack(): boolean {
    return this.attackHeld && this.attackHoldTimer >= 0.14 && !this.chargedTriggeredThisHold;
  }

  getAttackChargeProgress(): number {
    if (!this.attackHeld || this.chargedTriggeredThisHold) return 0;
    return Math.min(1, Math.max(0, (this.attackHoldTimer - 0.14) / (this.chargeThresholdSeconds - 0.14)));
  }

  update(dt: number): void {
    if (this.attackHeld && !this.chargedTriggeredThisHold) {
      this.attackHoldTimer += dt;
      if (this.attackHoldTimer >= this.chargeThresholdSeconds) {
        this.chargedTriggeredThisHold = true;
        this.actionsQueued.add('chargedAttack');
      }
    }
  }

  getMoveAxes(): { forward: number; right: number } {
    let forward = 0;
    let right = 0;
    if (this.keysDown.has('KeyW') || this.keysDown.has('ArrowUp')) forward += 1;
    if (this.keysDown.has('KeyS') || this.keysDown.has('ArrowDown')) forward -= 1;
    if (this.keysDown.has('KeyD') || this.keysDown.has('ArrowRight')) right += 1;
    if (this.keysDown.has('KeyA') || this.keysDown.has('ArrowLeft')) right -= 1;
    return { forward, right };
  }

  consumeAction(action: GameAction): boolean {
    if (!this.actionsQueued.has(action)) return false;
    this.actionsQueued.delete(action);
    return true;
  }

  peekAction(action: GameAction): boolean {
    return this.actionsQueued.has(action);
  }

  consumeMouseDelta(): { dx: number; dy: number } {
    const dx = this.mouseDeltaX;
    const dy = this.mouseDeltaY;
    this.mouseDeltaX = 0;
    this.mouseDeltaY = 0;
    return { dx, dy };
  }

  consumeWheelDelta(): number {
    const w = this.wheelDelta;
    this.wheelDelta = 0;
    return w;
  }

  endFrame(): void {
    this.actionsQueued.clear();
    this.mouseDeltaX = 0;
    this.mouseDeltaY = 0;
    this.wheelDelta = 0;
  }

  private beginAttackHold(): void {
    this.attackHeld = true;
    this.attackHoldTimer = 0;
    this.chargedTriggeredThisHold = false;
  }

  private releaseAttackHold(): void {
    if (!this.attackHeld) return;
    if (!this.chargedTriggeredThisHold) {
      this.actionsQueued.add('attackTap');
    }
    this.attackHeld = false;
    this.attackHoldTimer = 0;
    this.chargedTriggeredThisHold = false;
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (e.repeat) {
      this.keysDown.add(e.code);
      return;
    }
    this.keysDown.add(e.code);

    switch (e.code) {
      case 'Space':
        e.preventDefault();
        this.actionsQueued.add('jump');
        break;
      case 'KeyC':
        this.actionsQueued.add('dodge');
        break;
      case 'KeyE':
        this.actionsQueued.add('skill');
        break;
      case 'KeyQ':
        this.actionsQueued.add('burst');
        break;
      case 'KeyF':
        this.actionsQueued.add('interact');
        break;
      case 'KeyJ':
        this.beginAttackHold();
        break;
      case 'KeyT':
        this.actionsQueued.add('toggleTime');
        break;
      case 'KeyG':
        this.actionsQueued.add('toggleQuality');
        break;
      case 'Digit1':
        this.actionsQueued.add('party1');
        break;
      case 'Digit2':
        this.actionsQueued.add('party2');
        break;
      case 'Digit3':
        this.actionsQueued.add('party3');
        break;
      case 'Digit4':
        this.actionsQueued.add('party4');
        break;
      case 'KeyH':
        this.actionsQueued.add('toggleHelp');
        break;
      default:
        break;
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keysDown.delete(e.code);
    if (e.code === 'KeyJ') {
      this.releaseAttackHold();
    }
  };

  private handleWindowBlur = (): void => {
    this.keysDown.clear();
    this.draggingLook = false;
    this.attackHeld = false;
    this.attackHoldTimer = 0;
  };

  private handlePointerLockChange = (): void => {
    this.pointerLocked = document.pointerLockElement === this.targetElement;
    this.onPointerLockChangeCallback?.(this.pointerLocked);
  };

  private handleMouseDown = (e: MouseEvent): void => {
    if (!this.pointerLocked) {
      if (e.button === 0) {
        this.requestPointerLock();
        this.draggingLook = true;
        this.lastPointerX = e.clientX;
        this.lastPointerY = e.clientY;
      } else if (e.button === 2) {
        this.draggingLook = true;
        this.lastPointerX = e.clientX;
        this.lastPointerY = e.clientY;
      }
      return;
    }

    if (e.button === 0) {
      this.beginAttackHold();
    } else if (e.button === 2) {
      this.actionsQueued.add('dodge');
    }
  };

  private handleMouseUp = (e: MouseEvent): void => {
    this.draggingLook = false;
    if (e.button === 0 && this.attackHeld) {
      this.releaseAttackHold();
    }
  };

  private handleMouseMove = (e: MouseEvent): void => {
    if (this.pointerLocked) {
      this.mouseDeltaX += e.movementX;
      this.mouseDeltaY += e.movementY;
    } else if (this.draggingLook) {
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      this.mouseDeltaX += dx;
      this.mouseDeltaY += dy;
    }
  };

  private handleWheel = (e: WheelEvent): void => {
    this.wheelDelta += Math.sign(e.deltaY);
  };

  private handleContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  dispose(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleWindowBlur);
    document.removeEventListener('pointerlockchange', this.handlePointerLockChange);
    document.removeEventListener('mousemove', this.handleMouseMove);
    this.targetElement.removeEventListener('mousedown', this.handleMouseDown);
    window.removeEventListener('mouseup', this.handleMouseUp);
    this.targetElement.removeEventListener('wheel', this.handleWheel);
    this.targetElement.removeEventListener('contextmenu', this.handleContextMenu);
  }
}
