// Interface icons: Lucide strokes (ISC licence) turned into inline SVG.
// No emojis as icons: they look different on each system and do not inherit the colour.
import {
  Brain, Gamepad2, MessageSquare, Megaphone, Eraser, Trash2, X, Volume2, VolumeX, Mic, SendHorizontal, Square,
  Wrench, TriangleAlert, Check, Folder, ExternalLink, ArrowLeft, ArrowUp, ArrowDown, GitBranch, Rocket, Building2,
  Castle, Orbit, SlidersHorizontal, Hand, Monitor, CornerDownRight, Code, LoaderCircle, Eye, EyeOff, CircleCheck,
  CircleAlert, SquareCheck, Star, Sword, Siren, Shirt, Zap, Shuffle, Save, Compass, User, Palette, Glasses, Scissors, House,
  Tag, Pencil, Coffee, Volleyball, Plus, Armchair, SquareKanban, ListOrdered, Download, Heart, Shield, Car, Helicopter, Flame, Paperclip, File,
} from 'lucide';

const SET = {
  brain: Brain, play: Gamepad2, chat: MessageSquare, call: Megaphone, clear: Eraser, trash: Trash2, x: X,
  voice: Volume2, mute: VolumeX, mic: Mic, send: SendHorizontal, stop: Square, tool: Wrench, warn: TriangleAlert,
  check: Check, folder: Folder, open: ExternalLink, back: ArrowLeft, up: ArrowUp, down: ArrowDown, branch: GitBranch,
  rocket: Rocket, city: Building2, castle: Castle, orbit: Orbit, filter: SlidersHorizontal, hand: Hand,
  screen: Monitor, sub: CornerDownRight, code: Code, spin: LoaderCircle, eye: Eye, eyeOff: EyeOff, ok: CircleCheck,
  alert: CircleAlert, task: SquareCheck, box: Square, star: Star, sword: Sword, siren: Siren, shirt: Shirt,
  zap: Zap, shuffle: Shuffle, save: Save, compass: Compass, user: User, palette: Palette, glasses: Glasses, scissors: Scissors, home: House,
  tag: Tag, edit: Pencil, coffee: Coffee, ball: Volleyball, plus: Plus, seat: Armchair, board: SquareKanban, queue: ListOrdered, update: Download, heart: Heart, vest: Shield, car: Car, fly: Helicopter, flame: Flame, clip: Paperclip, file: File,
};

// what lucide does not draw: the weapons of play mode, with the same strokes
const P = (...ds) => ds.map((d) => ['path', { d }]);
Object.assign(SET, {
  hands: P('M7 11V6.5a1.5 1.5 0 0 1 3 0V11', 'M10 10V5.5a1.5 1.5 0 0 1 3 0V10', 'M13 10V6.5a1.5 1.5 0 0 1 3 0V11', 'M16 11V8.5a1.5 1.5 0 0 1 3 0V14a6 6 0 0 1-6 6h-2a6 6 0 0 1-6-6v-1.5A2.5 2.5 0 0 1 7.5 10H12'),
  skate: P('M2.5 8.5c.8 2 2.2 2.9 4 2.9h11c1.800 0 3.200-.9 4-2.900', 'M8 13.200v1.600', 'M16 13.200v1.600', 'M8 18.200a1.700 1.700 0 1 0 0-3.400 1.700 1.700 0 0 0 0 3.400z', 'M16 18.200a1.700 1.700 0 1 0 0-3.400 1.700 1.700 0 0 0 0 3.400z'),
  katana: P('M21 3c-4 2-9 6-13 11', 'M21 3c-2 5-6 9-11.5 12.5', 'M6 12.5l5.5 5.5', 'M8 16l-4.5 4.5'),
  pistol: P('M3 7h17v4H11l-1 3H7.5l-1.5 6H2.5l2-9H3z', 'M10 14v-3'),
  ak: P('M1.5 10h4l2-1h8v3H11', 'M15.5 9.5h7', 'M19.5 9.5V7.5', 'M1.5 10v4l4.5-2h2', 'M8 12l-1.5 4', 'M11 12c0 3 1 5 3 6.5l1.5-1.5c-1.5-1.5-2-3-2-5'),
  bazooka: P('M4 9h14v4H4z', 'M4 9L1.5 7.5v7L4 13', 'M18 9.5l4.5 1.5-4.5 1.5', 'M8 13v4', 'M13 13v3.5', 'M9 9V6.5h3'),
});

const attrs = (o) => Object.entries(o).map(([k, v]) => `${k}="${v}"`).join(' ');
const cache = new Map();

// icon('brain') → '<svg …>' · size in px, stroke = line width
export function icon(name, { size = 16, stroke = 2, cls = '' } = {}) {
  const key = `${name}:${size}:${stroke}:${cls}`;
  if (cache.has(key)) return cache.get(key);
  const node = SET[name];
  if (!node) throw new Error(`Unknown icon: ${name}`);
  const inner = node.map(([tag, a]) => `<${tag} ${attrs(a)}/>`).join('');
  const svg = `<svg class="ico ${cls}" xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
  cache.set(key, svg);
  return svg;
}
