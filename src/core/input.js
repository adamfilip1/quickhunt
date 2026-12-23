// Keyboard and mouse, collected between two frames. Movement keys go by position on the keyboard (KeyW...), so AZERTY and Czech layouts work.
export class Input {
  constructor(canvas) {
    this.canvas = canvas; this.down = new Set(); this.hit = new Set(); this.dx = 0; this.dy = 0; this.wheel = 0; this.left = false; this.right = false; this.clicked = false; this.rclicked = false; this.rTime = 0; this.active = false; this.onUnlock = null; this.lastLock = 0; this.wanted = false;
    const typing = e => /INPUT|TEXTAREA|SELECT/.test(e.target?.tagName || '');
    addEventListener('keydown', e => { if (typing(e)) return; if (e.code === 'Escape' && this.locked) document.exitPointerLock(); /* in full screen the browser may leave Escape to us */ if (!e.repeat) this.hit.add(e.code); this.down.add(e.code); if (this.active && ['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ControlLeft'].includes(e.code)) e.preventDefault(); });
    addEventListener('keyup', e => this.down.delete(e.code)); addEventListener('blur', () => { this.down.clear(); this.left = this.right = false; });
    canvas.addEventListener('mousedown', e => { if (!this.active) return; if (!this.locked && !this.free) { this.lock(); return; } const b = e.button === 0 && e.ctrlKey && this.ctrlRight ? 2 : e.button; if (b === 0) { this.left = this.clicked = true; } this.byCtrl = b !== e.button; if (b === 2) { this.right = this.rclicked = true; this.rTime = performance.now(); } e.preventDefault(); });
    addEventListener('mouseup', e => { if (e.button === 0) this.left = false; if (e.button === 2 || (e.button === 0 && this.byCtrl)) { this.byCtrl = false; this.right = false; this.rUp = performance.now() - this.rTime; } }); canvas.addEventListener('contextmenu', e => e.preventDefault());
    addEventListener('mousemove', e => { if (this.locked) { if (Math.abs(e.movementX) < 400 && Math.abs(e.movementY) < 400) { this.dx += e.movementX; this.dy += e.movementY; } } else if (this.free && this.active) { this.dx += e.movementX; this.dy += e.movementY; this.px = e.clientX / innerWidth * 2 - 1; this.py = e.clientY / innerHeight * 2 - 1; } });
    canvas.addEventListener('wheel', e => { if (this.active) { this.wheel += Math.sign(e.deltaY); e.preventDefault(); } }, { passive: false });
    document.addEventListener('pointerlockchange', () => { if (this.locked && !this.wanted) { document.exitPointerLock(); return; } /* granted after we changed our mind */ if (!this.locked) { this.lastLock = performance.now(); this.left = this.right = false; if (this.wanted) this.onUnlock?.(); /* Escape or another window, not our own release() */ } });
  }
  get locked() { return document.pointerLockElement === this.canvas; }
  lock() { this.wanted = true; if (this.locked) return; try { const p = this.canvas.requestPointerLock({ unadjustedMovement: false }); p?.catch?.(() => { if (performance.now() - this.lastLock > 2500 && (this.failed = (this.failed || 0) + 1) > 1) this.free = true; }); } catch { this.free = true; } }
  /** Where the page may not capture the mouse, it still turns with the pointer, and keeps turning while the pointer rests at an edge. */
  edge(dt) { if (!this.free || !this.active || this.locked) return; const k = v => { const a = Math.abs(v || 0); return a > 0.9 ? Math.sign(v) * Math.min(1, (a - 0.9) / 0.09) : 0; }; this.dx += k(this.px) * 900 * dt; this.dy += k(this.py) * 450 * dt; }
  release() { this.wanted = false; if (this.locked) document.exitPointerLock(); }
  key(...codes) { return codes.some(c => this.down.has(c)); }
  pressed(...codes) { return codes.some(c => this.hit.has(c)); }
  /** Call at the end of a frame. */
  flush() { this.hit.clear(); this.dx = this.dy = this.wheel = 0; this.clicked = this.rclicked = false; this.rUp = 0; }
}
