import { fireEvent } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { DEFAULT_BINDINGS, mapKeyboardAndMouse } from '../bindings.ts';
import { KeyboardAdapter } from './keyboard.ts';
import { MouseAdapter } from './mouse.ts';

let keyboard: KeyboardAdapter;
let mouse: MouseAdapter;
let listeners: AbortController;

beforeEach(() => {
  listeners = new AbortController();
  keyboard = new KeyboardAdapter();
  mouse = new MouseAdapter();
  keyboard.attach(listeners.signal);
  mouse.attach(listeners.signal);
});
afterEach(() => {
  listeners.abort();
  document.body.innerHTML = '';
});

const down = (code: string, options = {}) => fireEvent.keyDown(document.body, { code, ...options });
const up = (code: string, options = {}) => fireEvent.keyUp(document.body, { code, ...options });
const keys = () => [...keyboard.read()];
const sample = () => mapKeyboardAndMouse(keyboard.read(), mouse.read(), DEFAULT_BINDINGS);

function element(html: string): Element {
  document.body.innerHTML = html;
  const child = document.body.firstElementChild;
  if (!child) throw new Error('No element');
  return child;
}

describe('keyboard', () => {
  it('maps keys by position to actions', () => {
    down('Enter');
    down('Escape');
    expect(sample().actions).toMatchObject({ CONFIRM: 1, CANCEL: 1, MENU: 0 });
  });

  it('turns arrows and WASD into directions of at most length 1', () => {
    down('KeyW');
    down('ArrowRight');
    const { actions, analog } = sample();
    expect(actions).toMatchObject({ NAVIGATE_UP: 1, NAVIGATE_RIGHT: 1 });
    expect(analog.NAVIGATION?.x).toBeCloseTo(Math.SQRT1_2);
    expect(analog.NAVIGATION?.y).toBeCloseTo(Math.SQRT1_2);
  });

  it('does not lose a tap shorter than one update', () => {
    down('Enter');
    up('Enter');
    expect(keys()).toEqual(['Enter']);
    expect(keys()).toEqual([]);
  });

  it('keeps two taps between updates apart, and what follows in order', () => {
    for (const code of ['KeyP', 'KeyP', 'Enter']) {
      down(code);
      up(code);
    }
    expect([keys(), keys(), keys(), keys(), keys()]).toEqual([
      ['KeyP'],
      [],
      ['KeyP'],
      ['Enter'],
      [],
    ]);
  });

  it('notices that a key was let go and pressed again between updates', () => {
    down('KeyP');
    expect(keys()).toEqual(['KeyP']);
    up('KeyP');
    down('KeyP');
    expect([keys(), keys(), keys()]).toEqual([[], ['KeyP'], ['KeyP']]);
  });

  it('forgets taps that were not read when it is cleared', () => {
    down('KeyP');
    up('KeyP');
    down('KeyP');
    keyboard.clear();
    expect([keys(), keys()]).toEqual([[], []]);
  });

  it('ignores browser shortcuts and events that the page already handled', () => {
    down('KeyP', { ctrlKey: true });
    document.body.addEventListener('keydown', (event) => event.preventDefault(), { once: true });
    down('Escape');
    expect(keys()).toEqual([]);
  });

  it('ignores typing, and Enter on a focused control', () => {
    fireEvent.keyDown(element('<input />'), { code: 'KeyW' });
    const button = element('<button>Send</button>');
    fireEvent.keyDown(button, { code: 'Enter' });
    fireEvent.keyDown(button, { code: 'ArrowUp' });
    expect(keys()).toEqual(['ArrowUp']);
  });

  it('releases every key with Command, since macOS hides their releases', () => {
    down('KeyW');
    keyboard.read();
    up('MetaLeft', { key: 'Meta' });
    expect(keys()).toEqual([]);
  });

  it('releases every key when the context menu opens, which hides their releases', () => {
    down('KeyW');
    keyboard.read();
    fireEvent.contextMenu(document.body);
    expect(keys()).toEqual([]);
  });
});

describe('mouse', () => {
  it('maps buttons to actions and reports the pointer with y = up', () => {
    fireEvent.mouseMove(document.body, { clientX: window.innerWidth, clientY: 0 });
    fireEvent.mouseDown(document.body, { button: 0 });
    const { actions, analog } = sample();
    expect(actions).toMatchObject({ PRIMARY_ACTION: 1, SECONDARY_ACTION: 0 });
    expect(analog.POINTER).toEqual({ x: 1, y: 1 });
  });

  it('keeps two clicks between updates apart', () => {
    for (let click = 0; click < 2; click += 1) {
      fireEvent.mouseDown(document.body, { button: 0 });
      fireEvent.mouseUp(document.body, { button: 0 });
    }
    const sizes = Array.from({ length: 4 }, () => mouse.read().buttons.size);
    expect(sizes).toEqual([1, 0, 1, 0]);
  });

  it('ignores clicks on page controls', () => {
    fireEvent.mouseDown(element('<button>Send</button>'), { button: 0 });
    expect(mouse.read().buttons.size).toBe(0);
  });

  it('accumulates the wheel between reads, in notches', () => {
    fireEvent.wheel(document.body, { deltaY: -100 });
    fireEvent.wheel(document.body, { deltaY: -3, deltaMode: 1 });
    expect(mouse.read().scroll.y).toBe(2);
    expect(mouse.read().scroll.y).toBe(0);
  });

  it('does not keep a button down after an unreported release', () => {
    fireEvent.mouseDown(document.body, { button: 0 });
    mouse.read();
    fireEvent.mouseMove(document.body, { buttons: 0 });
    expect(mouse.read().buttons.size).toBe(0);

    fireEvent.mouseDown(document.body, { button: 2 });
    mouse.read();
    fireEvent.contextMenu(document.body);
    expect(mouse.read().buttons.size).toBe(0);
  });
});
