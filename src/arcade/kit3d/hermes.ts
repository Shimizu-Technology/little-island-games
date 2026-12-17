/**
 * Hermes has no FinalizationRegistry (and older builds no WeakRef). three's WebGLRenderer uses
 * both only to forget GPU bookkeeping for objects the garbage collector has already freed.
 * Scenes built with kit3d dispose every geometry, material and texture themselves, so a registry
 * that never fires loses nothing. Imported before three so the renderer finds them.
 */
const scope = globalThis as Record<string, unknown>;

if (typeof scope.FinalizationRegistry === 'undefined') {
  scope.FinalizationRegistry = class {
    register() {}
    unregister() { return false; }
  };
}
if (typeof scope.WeakRef === 'undefined') {
  scope.WeakRef = class<T> {
    constructor(private readonly target: T) {}
    deref() { return this.target; }
  };
}

export {};
