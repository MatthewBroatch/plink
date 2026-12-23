type Kid = Node | string | null | undefined | false;
type Props = Record<string, unknown>;
/** h('button.buy', { onclick }, 'Buy'). Text goes in as text, never as markup. */
export function h(spec: string, props?: Props | null, ...kids: Kid[]): HTMLElement {
  const [tag, ...cls] = spec.split('.');
  const e = document.createElement(tag || 'div');
  if (cls.length) e.className = cls.join(' ');
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) (e as unknown as Props)[k] = v;
    else e.setAttribute(k, v === true ? '' : String(v));
  }
  e.append(...kids.filter((k): k is Node | string => !!k || k === ''));
  return e;
}
/** Our own icon strings only. */
export function svg(markup: string, cls = 'ico'): HTMLElement {
  const e = document.createElement('span');
  e.className = cls; e.setAttribute('aria-hidden', 'true'); e.innerHTML = markup;
  return e;
}

/** A finger or mouse button that is down. What it is on must not be swapped for a copy before it comes up, or the tap is lost. */
let pressed: { on: Node; till: number } | null = null;
if (typeof addEventListener === 'function') {
  addEventListener('pointerdown', (e) => { pressed = { on: e.target as Node, till: performance.now() + 350 }; }, true);
  // The click comes just after the finger has gone.
  for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { if (pressed) pressed.till = Math.min(pressed.till, performance.now() + 40); }, true);
}
/** A piece of UI that rebuilds when `sig` changes and patches its live values in between. */
export class View {
  readonly el: HTMLElement;
  private sig = '\0';
  private live: (() => void)[] = [];
  constructor(spec: string, private getSig: () => string, private build: (v: View) => Kid[]) { this.el = h(spec); }
  /** Run `apply` whenever `get()` changes. */
  watch<T extends string | number | boolean>(get: () => T, apply: (v: T) => void) {
    let old: T | undefined;
    const f = () => { const v = get(); if (v !== old) { old = v; apply(v); } };
    f(); this.live.push(f);
  }
  text(spec: string, get: () => string) { const e = h(spec); this.watch(get, (v) => { e.textContent = v; }); return e; }
  bar(spec: string, get: () => number) {
    const i = h('i'), e = h(spec, null, i);
    this.watch(() => Math.round(Math.max(0, Math.min(1, get())) * 1000) / 1000, (v) => { i.style.transform = `scaleX(${v})`; });
    return e;
  }
  /** A part that rebuilds alone when `key` changes, and hides when it is empty. */
  block(spec: string, key: () => string, build: () => Kid[]) {
    const e = h(spec); let mine: (() => void)[] = [];
    this.watch(key, (k) => {
      const outer = this.live; this.live = [];
      e.hidden = !k; e.replaceChildren(...(k ? build() : []).filter((x): x is Node | string => !!x));
      mine = this.live; this.live = outer;
    });
    this.live.push(() => { for (const f of mine) f(); });
    return e;
  }
  update() {
    const s = this.getSig();
    if (s !== this.sig) {
      if (pressed && this.sig !== '\0' && performance.now() < pressed.till && this.el.contains(pressed.on)) return;
      this.sig = s; this.live = [];
      const top = this.el.scrollTop, focus = document.activeElement?.id;
      this.el.replaceChildren(...this.build(this).filter((k): k is Node | string => !!k));
      this.el.scrollTop = top;
      if (focus && !document.activeElement?.id) document.getElementById(focus)?.focus({ preventScroll: true });
    } else for (const f of this.live) f();
  }
}
