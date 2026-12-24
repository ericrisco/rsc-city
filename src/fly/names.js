// How what you fly, and the place it waits on, are called in each style.
import { say } from '../i18n.js';

export const padName = (style) => ({ space: () => say('Launch pad'), medieval: () => say("Dragon's nest"), mars: () => say('Landing pad') }[style] || (() => say('Helipad')))();
export const flyText = (kind) => ({ heli: () => say('<kbd>F</kbd> fly the helicopter'), ship: () => say('<kbd>F</kbd> fly the ship'), tilt: () => say('<kbd>F</kbd> fly the tiltrotor'), dragon: () => say('<kbd>F</kbd> ride the dragon') })[kind]();
