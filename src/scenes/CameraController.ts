import Phaser from 'phaser';
import { CAMERA_CONFIG } from '../config';

export interface CameraControllerOptions {
  worldWidth: number;
  worldHeight: number;
  /** Returns true when a single pointer drag should pan the camera (false when painting). */
  isSinglePointerPanEnabled: () => boolean;
  /** Optional check to block canvas pointer capture over HUD areas. */
  isPointerBlocked?: (x: number, y: number) => boolean;
  /** Called whenever zoom or camera position changes (e.g. to refresh zoom indicator). */
  onCameraChange?: () => void;
  /** Optional callback invoked when the user presses C to re-center. */
  onCenterRequested?: () => void;
}

interface TrackedPointer {
  x: number;
  y: number;
}

/**
 * CameraController manages world navigation across desktop and iPad touch:
 * - 1-finger touch drag (or left-click drag in Pan mode) with smooth flick inertia
 * - 2-finger pinch-to-zoom with simultaneous 2-finger pan (even while in Paint mode)
 * - Double-tap canvas to zoom in (or reset to 100% if already zoomed in)
 * - Mouse wheel & Magic Keyboard trackpad pinch/scroll zoom toward pointer
 * - Keyboard WASD / Arrow panning and +/- zoom keys
 *
 * Uses exact closed-form screen-to-world math rather than camera.getWorldPoint()
 * after setZoom() so multiple zoom/pinch events in a single frame stay drift-free.
 */
export class CameraController {
  private scene: Phaser.Scene;
  private camera: Phaser.Cameras.Scene2D.Camera;
  private worldWidth: number;
  private worldHeight: number;
  private isSinglePointerPanEnabled: () => boolean;
  private isPointerBlocked?: (x: number, y: number) => boolean;
  private onCameraChange?: () => void;
  private onCenterRequested?: () => void;

  // Active pointers currently controlling the world canvas (excludes HUD touches)
  private activePointers: Map<number, TrackedPointer> = new Map();
  private dragStartX: number = 0;
  private dragStartY: number = 0;
  private lastPanX: number = 0;
  private lastPanY: number = 0;
  private lastMoveTime: number = 0;
  private hasDragged: boolean = false;
  private wasMultiTouch: boolean = false;

  // Pinch state
  private pinchPrevDist: number = 0;
  private pinchPrevMidX: number = 0;
  private pinchPrevMidY: number = 0;

  // Smooth flick inertia velocity in screen px/s
  private inertiaVx: number = 0;
  private inertiaVy: number = 0;

  // Double-tap tracking
  private lastTapTime: number = 0;
  private lastTapX: number = 0;
  private lastTapY: number = 0;

  // Keyboard bindings
  private panKeys?: {
    w: Phaser.Input.Keyboard.Key;
    s: Phaser.Input.Keyboard.Key;
    a: Phaser.Input.Keyboard.Key;
    d: Phaser.Input.Keyboard.Key;
    up: Phaser.Input.Keyboard.Key;
    down: Phaser.Input.Keyboard.Key;
    left: Phaser.Input.Keyboard.Key;
    right: Phaser.Input.Keyboard.Key;
  };

  // Bound event listeners for clean teardown
  private readonly handlePointerDown: (pointer: Phaser.Input.Pointer, currentlyOver: Phaser.GameObjects.GameObject[]) => void;
  private readonly handlePointerMove: (pointer: Phaser.Input.Pointer) => void;
  private readonly handlePointerUp: (pointer: Phaser.Input.Pointer) => void;
  private readonly handleWheel: (pointer: Phaser.Input.Pointer, _objs: unknown, _dx: number, deltaY: number) => void;
  private readonly handleKeyZoomOut: () => void;
  private readonly handleKeyZoomIn: () => void;
  private readonly handleKeyCenter: () => void;

  constructor(scene: Phaser.Scene, camera: Phaser.Cameras.Scene2D.Camera, options: CameraControllerOptions) {
    this.scene = scene;
    this.camera = camera;
    this.worldWidth = options.worldWidth;
    this.worldHeight = options.worldHeight;
    this.isSinglePointerPanEnabled = options.isSinglePointerPanEnabled;
    this.isPointerBlocked = options.isPointerBlocked;
    this.onCameraChange = options.onCameraChange;
    this.onCenterRequested = options.onCenterRequested;

    // Configure bounds and center on colony (world center)
    this.camera.setBounds(0, 0, this.worldWidth, this.worldHeight);
    this.centerOn(this.worldWidth / 2, this.worldHeight / 2, 1.0);

    // Bind pointer handlers
    this.handlePointerDown = this.onPointerDown.bind(this);
    this.handlePointerMove = this.onPointerMove.bind(this);
    this.handlePointerUp = this.onPointerUp.bind(this);
    this.handleWheel = this.onWheel.bind(this);

    this.scene.input.on('pointerdown', this.handlePointerDown);
    this.scene.input.on('pointermove', this.handlePointerMove);
    this.scene.input.on('pointerup', this.handlePointerUp);
    this.scene.input.on('pointerupoutside', this.handlePointerUp);
    this.scene.input.on('wheel', this.handleWheel);

    // Bind keyboard handlers when keyboard plugin is available
    this.handleKeyZoomOut = () => this.zoomByFactor(1 - CAMERA_CONFIG.ZOOM_STEP);
    this.handleKeyZoomIn = () => this.zoomByFactor(1 + CAMERA_CONFIG.ZOOM_STEP);
    this.handleKeyCenter = () => {
      if (this.onCenterRequested) {
        this.onCenterRequested();
      } else {
        this.centerOn(this.worldWidth / 2, this.worldHeight / 2, 1.0);
      }
    };

    if (this.scene.input.keyboard) {
      const kb = this.scene.input.keyboard;
      this.panKeys = {
        w: kb.addKey(Phaser.Input.Keyboard.KeyCodes.W),
        s: kb.addKey(Phaser.Input.Keyboard.KeyCodes.S),
        a: kb.addKey(Phaser.Input.Keyboard.KeyCodes.A),
        d: kb.addKey(Phaser.Input.Keyboard.KeyCodes.D),
        up: kb.addKey(Phaser.Input.Keyboard.KeyCodes.UP),
        down: kb.addKey(Phaser.Input.Keyboard.KeyCodes.DOWN),
        left: kb.addKey(Phaser.Input.Keyboard.KeyCodes.LEFT),
        right: kb.addKey(Phaser.Input.Keyboard.KeyCodes.RIGHT),
      };
      kb.on('keydown-MINUS', this.handleKeyZoomOut);
      kb.on('keydown-NUMPAD_SUBTRACT', this.handleKeyZoomOut);
      kb.on('keydown-PLUS', this.handleKeyZoomIn);
      kb.on('keydown-NUMPAD_ADD', this.handleKeyZoomIn);
      kb.on('keydown-C', this.handleKeyCenter);
    }
  }

  /**
   * Update camera world bounds (used when switching between Surface and Underground layers).
   */
  public setWorldBounds(worldWidth: number, worldHeight: number): void {
    this.stopInertia();
    this.worldWidth = worldWidth;
    this.worldHeight = worldHeight;
    this.camera.setBounds(0, 0, worldWidth, worldHeight);
  }

  /**
   * Snapshot the current viewport center and zoom for restoring later.
   */
  public getViewState(): { centerX: number; centerY: number; zoom: number } {
    return {
      centerX: this.camera.scrollX + this.camera.width * 0.5,
      centerY: this.camera.scrollY + this.camera.height * 0.5,
      zoom: this.camera.zoom,
    };
  }

  /**
   * Live minimum zoom so the full world fits within the current viewport dimensions.
   */
  public getMinZoom(): number {
    const w = this.camera.width || this.scene.scale.width;
    const h = this.camera.height || this.scene.scale.height;
    return Math.min(w / this.worldWidth, h / this.worldHeight);
  }

  /**
   * True while 2+ pointers are active on the canvas (pinch gesture in progress).
   */
  public isPinching(): boolean {
    return this.activePointers.size >= 2;
  }

  /**
   * True if the given pointer ID is tracked as a world canvas interaction (not a HUD touch).
   */
  public isWorldPointer(pointerId: number): boolean {
    return this.activePointers.has(pointerId);
  }

  /**
   * Convert a screen coordinate to world coordinates using exact current zoom & scroll.
   */
  public screenToWorld(screenX: number, screenY: number): { x: number; y: number } {
    const cam = this.camera;
    const halfW = cam.width * 0.5;
    const halfH = cam.height * 0.5;
    return {
      x: cam.scrollX + halfW + (screenX - halfW) / cam.zoom,
      y: cam.scrollY + halfH + (screenY - halfH) / cam.zoom,
    };
  }

  /**
   * Zoom camera by a multiplicative factor, anchored at viewport center.
   */
  public zoomByFactor(factor: number): void {
    this.stopInertia();
    const cx = this.camera.width * 0.5;
    const cy = this.camera.height * 0.5;
    this.zoomToPoint(this.camera.zoom * factor, cx, cy);
  }

  /**
   * Set zoom level while pinning the world point under (fromScreenX, fromScreenY)
   * so that it ends up at (screenX, screenY). Works accurately across multiple
   * events within a single frame without waiting for Phaser's preRender().
   */
  public zoomToPoint(
    targetZoom: number,
    screenX: number,
    screenY: number,
    fromScreenX: number = screenX,
    fromScreenY: number = screenY
  ): void {
    const cam = this.camera;
    const oldZoom = cam.zoom;
    const newZoom = Phaser.Math.Clamp(targetZoom, this.getMinZoom(), CAMERA_CONFIG.MAX_ZOOM);
    const halfW = cam.width * 0.5;
    const halfH = cam.height * 0.5;

    const wx = cam.scrollX + halfW + (fromScreenX - halfW) / oldZoom;
    const wy = cam.scrollY + halfH + (fromScreenY - halfH) / oldZoom;

    cam.setZoom(newZoom);

    let nextScrollX = wx - halfW - (screenX - halfW) / newZoom;
    let nextScrollY = wy - halfH - (screenY - halfH) / newZoom;

    if (cam.useBounds) {
      nextScrollX = cam.clampX(nextScrollX);
      nextScrollY = cam.clampY(nextScrollY);
    }

    cam.scrollX = nextScrollX;
    cam.scrollY = nextScrollY;
    this.onCameraChange?.();
  }

  /**
   * Center the camera on a world coordinate, optionally setting a zoom level.
   */
  public centerOn(worldX: number, worldY: number, zoom?: number): void {
    this.stopInertia();
    if (zoom !== undefined) {
      const clamped = Phaser.Math.Clamp(zoom, this.getMinZoom(), CAMERA_CONFIG.MAX_ZOOM);
      this.camera.setZoom(clamped);
    }
    this.camera.centerOn(worldX, worldY);
    if (this.camera.useBounds) {
      this.camera.scrollX = this.camera.clampX(this.camera.scrollX);
      this.camera.scrollY = this.camera.clampY(this.camera.scrollY);
    }
    this.onCameraChange?.();
  }

  /**
   * Keep zoom and scroll valid after viewport resize or iPad orientation change.
   */
  public handleResize(): void {
    const minZoom = this.getMinZoom();
    if (this.camera.zoom < minZoom) {
      this.camera.setZoom(minZoom);
    }
    if (this.camera.useBounds) {
      this.camera.scrollX = this.camera.clampX(this.camera.scrollX);
      this.camera.scrollY = this.camera.clampY(this.camera.scrollY);
    }
    this.onCameraChange?.();
  }

  /**
   * Per-frame update for keyboard panning and touch flick inertia.
   */
  public update(deltaTime: number): void {
    const cam = this.camera;

    // Keyboard WASD / Arrow panning
    if (this.panKeys) {
      const panSpeed = (CAMERA_CONFIG.PAN_SPEED / cam.zoom) * deltaTime;
      let moved = false;

      if (this.panKeys.w.isDown || this.panKeys.up.isDown) {
        cam.scrollY -= panSpeed;
        moved = true;
      }
      if (this.panKeys.s.isDown || this.panKeys.down.isDown) {
        cam.scrollY += panSpeed;
        moved = true;
      }
      if (this.panKeys.a.isDown || this.panKeys.left.isDown) {
        cam.scrollX -= panSpeed;
        moved = true;
      }
      if (this.panKeys.d.isDown || this.panKeys.right.isDown) {
        cam.scrollX += panSpeed;
        moved = true;
      }

      if (moved) {
        this.stopInertia();
        if (cam.useBounds) {
          cam.scrollX = cam.clampX(cam.scrollX);
          cam.scrollY = cam.clampY(cam.scrollY);
        }
      }
    }

    // Touch pan flick inertia when no fingers are touching the canvas
    if (this.activePointers.size === 0 && (this.inertiaVx !== 0 || this.inertiaVy !== 0)) {
      this.panByScreenDelta(this.inertiaVx * deltaTime, this.inertiaVy * deltaTime);

      const decay = Math.exp(-CAMERA_CONFIG.PAN_INERTIA_DAMPING * deltaTime);
      this.inertiaVx *= decay;
      this.inertiaVy *= decay;

      if (Math.hypot(this.inertiaVx, this.inertiaVy) < CAMERA_CONFIG.PAN_INERTIA_MIN_SPEED) {
        this.stopInertia();
      }
    }
  }

  /**
   * Clean up all input listeners.
   */
  public destroy(): void {
    this.scene.input.off('pointerdown', this.handlePointerDown);
    this.scene.input.off('pointermove', this.handlePointerMove);
    this.scene.input.off('pointerup', this.handlePointerUp);
    this.scene.input.off('pointerupoutside', this.handlePointerUp);
    this.scene.input.off('wheel', this.handleWheel);

    if (this.scene.input.keyboard) {
      const kb = this.scene.input.keyboard;
      kb.off('keydown-MINUS', this.handleKeyZoomOut);
      kb.off('keydown-NUMPAD_SUBTRACT', this.handleKeyZoomOut);
      kb.off('keydown-PLUS', this.handleKeyZoomIn);
      kb.off('keydown-NUMPAD_ADD', this.handleKeyZoomIn);
      kb.off('keydown-C', this.handleKeyCenter);

      if (this.panKeys) {
        for (const key of Object.values(this.panKeys)) {
          kb.removeKey(key, false);
        }
        this.panKeys = undefined;
      }
    }

    this.activePointers.clear();
  }

  private panByScreenDelta(dx: number, dy: number): void {
    const cam = this.camera;
    let nextScrollX = cam.scrollX - dx / cam.zoom;
    let nextScrollY = cam.scrollY - dy / cam.zoom;

    if (cam.useBounds) {
      nextScrollX = cam.clampX(nextScrollX);
      nextScrollY = cam.clampY(nextScrollY);
    }

    cam.scrollX = nextScrollX;
    cam.scrollY = nextScrollY;
  }

  private stopInertia(): void {
    this.inertiaVx = 0;
    this.inertiaVy = 0;
  }

  private canPanWithSinglePointer(pointer: Phaser.Input.Pointer): boolean {
    if (!this.isSinglePointerPanEnabled()) {
      return false;
    }
    // On mouse, only pan with left button (allow right/middle clicks for pheromone shortcuts)
    if (!pointer.wasTouch && !pointer.leftButtonDown()) {
      return false;
    }
    return true;
  }

  private onPointerDown(
    pointer: Phaser.Input.Pointer,
    currentlyOver: Phaser.GameObjects.GameObject[]
  ): void {
    // Ignore touches/clicks that begin on HUD buttons
    if (currentlyOver.length > 0 || this.isPointerBlocked?.(pointer.x, pointer.y)) {
      return;
    }

    this.stopInertia();
    this.activePointers.set(pointer.id, { x: pointer.x, y: pointer.y });

    if (this.activePointers.size === 1) {
      this.dragStartX = pointer.x;
      this.dragStartY = pointer.y;
      this.lastPanX = pointer.x;
      this.lastPanY = pointer.y;
      this.lastMoveTime = performance.now();
      this.hasDragged = false;
      this.wasMultiTouch = false;
    } else if (this.activePointers.size >= 2) {
      this.wasMultiTouch = true;
      this.hasDragged = true;
      this.initializePinchState();
    }
  }

  private onPointerMove(pointer: Phaser.Input.Pointer): void {
    if (!this.activePointers.has(pointer.id)) {
      return;
    }

    this.activePointers.set(pointer.id, { x: pointer.x, y: pointer.y });

    // 2-finger pinch-to-zoom + simultaneous 2-finger pan (always active, even in Paint mode)
    if (this.activePointers.size >= 2) {
      const [p1, p2] = this.getFirstTwoPointers();
      const currDist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      const currMidX = (p1.x + p2.x) * 0.5;
      const currMidY = (p1.y + p2.y) * 0.5;

      if (this.pinchPrevDist > 10 && currDist > 10) {
        const scale = currDist / this.pinchPrevDist;
        this.zoomToPoint(
          this.camera.zoom * scale,
          currMidX,
          currMidY,
          this.pinchPrevMidX,
          this.pinchPrevMidY
        );
      }

      this.pinchPrevDist = currDist;
      this.pinchPrevMidX = currMidX;
      this.pinchPrevMidY = currMidY;
      return;
    }

    // Single pointer pan
    if (!this.canPanWithSinglePointer(pointer)) {
      return;
    }

    if (!this.hasDragged) {
      const moved = Math.hypot(pointer.x - this.dragStartX, pointer.y - this.dragStartY);
      if (moved < CAMERA_CONFIG.DRAG_THRESHOLD) {
        return;
      }
      this.hasDragged = true;
    }

    const dx = pointer.x - this.lastPanX;
    const dy = pointer.y - this.lastPanY;
    const now = performance.now();
    const dt = Math.max((now - this.lastMoveTime) / 1000, 0.004);

    this.panByScreenDelta(dx, dy);

    // Smooth instantaneous velocity for flick inertia on touch release
    if (pointer.wasTouch) {
      const instVx = dx / dt;
      const instVy = dy / dt;
      this.inertiaVx = this.inertiaVx * 0.5 + instVx * 0.5;
      this.inertiaVy = this.inertiaVy * 0.5 + instVy * 0.5;
    }

    this.lastPanX = pointer.x;
    this.lastPanY = pointer.y;
    this.lastMoveTime = now;
  }

  private onPointerUp(pointer: Phaser.Input.Pointer): void {
    if (!this.activePointers.has(pointer.id)) {
      return;
    }

    this.activePointers.delete(pointer.id);

    // Transitioning from 2 fingers -> 1 finger: re-anchor remaining finger cleanly (no jump)
    if (this.activePointers.size === 1) {
      const remaining = this.activePointers.values().next().value as TrackedPointer;
      this.lastPanX = remaining.x;
      this.lastPanY = remaining.y;
      this.dragStartX = remaining.x;
      this.dragStartY = remaining.y;
      this.lastMoveTime = performance.now();
      this.stopInertia();
      return;
    }

    if (this.activePointers.size >= 2) {
      this.initializePinchState();
      return;
    }

    // All fingers lifted
    const now = performance.now();
    if (!this.hasDragged && !this.wasMultiTouch && this.isSinglePointerPanEnabled() && pointer.wasTouch) {
      // Check for double-tap to zoom in (or reset to 100% when already zoomed far in)
      const delay = now - this.lastTapTime;
      const dist = Math.hypot(pointer.x - this.lastTapX, pointer.y - this.lastTapY);

      if (
        delay <= CAMERA_CONFIG.DOUBLE_TAP_MAX_DELAY_MS &&
        dist <= CAMERA_CONFIG.DOUBLE_TAP_MAX_DISTANCE
      ) {
        const targetZoom =
          this.camera.zoom >= CAMERA_CONFIG.MAX_ZOOM * 0.8
            ? 1.0
            : this.camera.zoom * CAMERA_CONFIG.DOUBLE_TAP_ZOOM_FACTOR;
        this.zoomToPoint(targetZoom, pointer.x, pointer.y);
        this.lastTapTime = 0;
      } else {
        this.lastTapTime = now;
        this.lastTapX = pointer.x;
        this.lastTapY = pointer.y;
      }
      this.stopInertia();
    } else if (!pointer.wasTouch || this.wasMultiTouch || now - this.lastMoveTime > 80) {
      // Only keep inertia for recent single-finger touch flicks
      this.stopInertia();
    }

    this.wasMultiTouch = false;
  }

  private onWheel(
    pointer: Phaser.Input.Pointer,
    _objs: unknown,
    _dx: number,
    deltaY: number
  ): void {
    if (deltaY === 0) return;

    this.stopInertia();

    // Smooth continuous zoom for trackpad pinch (Magic Keyboard / MacBook) and discrete steps for mouse wheel
    const domEvent = pointer.event as WheelEvent | undefined;
    const isTrackpadPinch = Boolean(domEvent?.ctrlKey) || Math.abs(deltaY) < 40;
    const factor = isTrackpadPinch
      ? Phaser.Math.Clamp(Math.exp(-deltaY * 0.01), 0.7, 1.4)
      : deltaY > 0
        ? 1 - CAMERA_CONFIG.ZOOM_STEP
        : 1 + CAMERA_CONFIG.ZOOM_STEP;

    this.zoomToPoint(this.camera.zoom * factor, pointer.x, pointer.y);
  }

  private initializePinchState(): void {
    const [p1, p2] = this.getFirstTwoPointers();
    this.pinchPrevDist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    this.pinchPrevMidX = (p1.x + p2.x) * 0.5;
    this.pinchPrevMidY = (p1.y + p2.y) * 0.5;
  }

  private getFirstTwoPointers(): [TrackedPointer, TrackedPointer] {
    const iter = this.activePointers.values();
    const p1 = iter.next().value as TrackedPointer;
    const p2 = iter.next().value as TrackedPointer;
    return [p1, p2];
  }
}
