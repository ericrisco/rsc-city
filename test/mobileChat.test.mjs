import test from 'node:test';
import assert from 'node:assert/strict';
import { fitChat, sendOnEnter } from '../src/mobileChat.js';

test('Return makes a new line on touch and keeps desktop keyboard shortcuts', () => {
  const enter = { key: 'Enter' };
  assert.equal(sendOnEnter(enter, true), false);
  assert.equal(sendOnEnter(enter, false), true);
  assert.equal(sendOnEnter({ ...enter, shiftKey: true }, false), false);
  assert.equal(sendOnEnter({ ...enter, isComposing: true }, false), false);
  assert.equal(sendOnEnter({ key: 'a' }, false), false);
});

test('the composer follows the keyboard without taking the reader away from older messages', () => {
  const viewport = Object.assign(new EventTarget(), { height: 720, offsetTop: 0, scale: 1 });
  const style = new Map();
  const back = { style: { setProperty: (k, v) => style.set(k, v) } };
  const messages = { scrollHeight: 1400, clientHeight: 500, scrollTop: 100 };
  const close = fitChat(back, messages, viewport);
  assert.equal(style.get('--chat-height'), '720px');
  viewport.height = 380;
  viewport.dispatchEvent(new Event('resize'));
  assert.equal(style.get('--chat-height'), '380px');
  assert.equal(messages.scrollTop, 100);
  viewport.offsetTop = 42;
  viewport.dispatchEvent(new Event('scroll'));
  assert.equal(style.get('--chat-top'), '42px');
  // At the bottom the keyboard should leave the newest reply on screen.
  messages.scrollTop = messages.scrollHeight - messages.clientHeight;
  viewport.height = 340;
  viewport.dispatchEvent(new Event('resize'));
  assert.equal(messages.scrollTop, messages.scrollHeight);
  viewport.scale = 2;
  viewport.height = 190;
  viewport.dispatchEvent(new Event('resize'));
  assert.equal(style.get('--chat-height'), '340px');
  close();
  viewport.scale = 1;
  viewport.height = 720;
  viewport.offsetTop = 0;
  viewport.dispatchEvent(new Event('resize'));
  viewport.dispatchEvent(new Event('scroll'));
  assert.equal(style.get('--chat-height'), '340px');
  assert.equal(style.get('--chat-top'), '42px');
  assert.doesNotThrow(fitChat(back, messages, null));
});
