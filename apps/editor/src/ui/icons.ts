// Los íconos del editor por su nombre de Lucide, que es como los nombran los descriptores. Uno que falte sale como una pieza
// de puzle: `tests/icons.test.ts` avisa.
import {
  Circle, Cloud, Gem, Grid3x3, Minus, MoveHorizontal, Radio, Sparkle, Square, SunDim, Volume2,
  ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Backpack, Ban, Bed, Bell, BookOpen, Box, Brush, Clapperboard, Coins, CopyCheck, CornerDownRight, DoorOpen, Eraser, EyeOff, Film, Ghost, GitBranch, GraduationCap, Heart, HeartPulse, House,
  LayoutDashboard, List, ListChecks, ListPlus, Lock, Map as MapIcon, MapPin, MessageCircle, MessageSquare, Move, Music, OctagonX, Package, PackageOpen, Palette, PanelsTopLeft, PanelTopOpen, Puzzle, Repeat, RotateCw, Route, Save, Settings, ShieldHalf,
  Signpost, Skull, SquareDashed, SquareDot, StickyNote, Store, Sun, Swords, TextCursorInput, Timer, ToggleLeft, ToggleRight, User, UserCheck, UserPlus, Users, Variable, Vibrate, Droplet, Hand, HeartCrack, Megaphone, ScanSearch, Sparkles, Sunrise, Sword, TrendingUp, Zap, type LucideIcon,
} from 'lucide-react';

export const ICONS: Readonly<Record<string, LucideIcon>> = {
  circle: Circle, cloud: Cloud, gem: Gem, 'grid-3x3': Grid3x3, minus: Minus, 'move-horizontal': MoveHorizontal, radio: Radio, sparkle: Sparkle, square: Square, 'sun-dim': SunDim, 'volume-2': Volume2,
  'arrow-down': ArrowDown, 'arrow-left': ArrowLeft, 'arrow-right': ArrowRight, 'arrow-up': ArrowUp, backpack: Backpack, ban: Ban, bed: Bed, bell: Bell, 'book-open': BookOpen, box: Box, brush: Brush, clapperboard: Clapperboard, coins: Coins, 'copy-check': CopyCheck,
  'corner-down-right': CornerDownRight, 'door-open': DoorOpen, eraser: Eraser, 'eye-off': EyeOff, film: Film, ghost: Ghost, 'git-branch': GitBranch, 'graduation-cap': GraduationCap, heart: Heart, 'heart-pulse': HeartPulse, house: House,
  'layout-dashboard': LayoutDashboard, list: List, 'list-checks': ListChecks, 'list-plus': ListPlus, lock: Lock, map: MapIcon, 'map-pin': MapPin, 'message-circle': MessageCircle, 'message-square': MessageSquare, move: Move, music: Music, 'octagon-x': OctagonX,
  package: Package, 'package-open': PackageOpen, palette: Palette, 'panels-top-left': PanelsTopLeft, 'panel-top-open': PanelTopOpen, puzzle: Puzzle, repeat: Repeat, 'rotate-cw': RotateCw, route: Route, save: Save, settings: Settings, 'shield-half': ShieldHalf,
  signpost: Signpost, skull: Skull, 'square-dashed': SquareDashed, 'square-dot': SquareDot, 'sticky-note': StickyNote, store: Store, sun: Sun, swords: Swords, 'text-cursor-input': TextCursorInput, timer: Timer, 'toggle-left': ToggleLeft,
  'toggle-right': ToggleRight, user: User, 'user-check': UserCheck, 'user-plus': UserPlus, users: Users, variable: Variable, vibrate: Vibrate,
  droplet: Droplet, hand: Hand, 'heart-crack': HeartCrack, megaphone: Megaphone, 'scan-search': ScanSearch, sparkles: Sparkles, sunrise: Sunrise, sword: Sword, 'trending-up': TrendingUp, zap: Zap,
};
