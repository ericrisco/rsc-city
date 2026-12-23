// Interface icons: Lucide strokes (ISC licence) turned into inline SVG.
// No emojis as icons: they look different on each system and do not inherit the colour.
import {
  Brain, Gamepad2, MessageSquare, Megaphone, Eraser, Trash2, X, Volume2, VolumeX, Mic, SendHorizontal, Square,
  Wrench, TriangleAlert, Check, Folder, ExternalLink, ArrowLeft, ArrowUp, ArrowDown, GitBranch, Rocket, Building2,
  Castle, Orbit, SlidersHorizontal, Hand, Monitor, CornerDownRight, Code, LoaderCircle, Eye, EyeOff, CircleCheck,
  CircleAlert, SquareCheck, Star, Sword, Siren, Shirt, Zap, Shuffle, Save, Compass, User, Palette, Glasses, Scissors, House,
  Tag, Pencil, Coffee, Volleyball, Plus, Armchair, SquareKanban, ListOrdered, Download,
} from 'lucide';

const SET = {
  brain: Brain, play: Gamepad2, chat: MessageSquare, call: Megaphone, clear: Eraser, trash: Trash2, x: X,
  voice: Volume2, mute: VolumeX, mic: Mic, send: SendHorizontal, stop: Square, tool: Wrench, warn: TriangleAlert,
  check: Check, folder: Folder, open: ExternalLink, back: ArrowLeft, up: ArrowUp, down: ArrowDown, branch: GitBranch,
  rocket: Rocket, city: Building2, castle: Castle, orbit: Orbit, filter: SlidersHorizontal, hand: Hand,
  screen: Monitor, sub: CornerDownRight, code: Code, spin: LoaderCircle, eye: Eye, eyeOff: EyeOff, ok: CircleCheck,
  alert: CircleAlert, task: SquareCheck, box: Square, star: Star, sword: Sword, siren: Siren, shirt: Shirt,
  zap: Zap, shuffle: Shuffle, save: Save, compass: Compass, user: User, palette: Palette, glasses: Glasses, scissors: Scissors, home: House,
  tag: Tag, edit: Pencil, coffee: Coffee, ball: Volleyball, plus: Plus, seat: Armchair, board: SquareKanban, queue: ListOrdered, update: Download,
};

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
