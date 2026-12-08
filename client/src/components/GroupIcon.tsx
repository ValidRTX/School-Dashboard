import { Rocket, Star, Cpu, Box, Wrench, Zap, Leaf, Anchor, Flame, Gem, Heart, Moon, Sun, Cog, Puzzle, Hexagon, type LucideIcon } from 'lucide-react';

export const ICONS: Record<string, LucideIcon> = { rocket: Rocket, star: Star, cpu: Cpu, box: Box, wrench: Wrench, zap: Zap, leaf: Leaf, anchor: Anchor, flame: Flame, gem: Gem, heart: Heart, moon: Moon, sun: Sun, cog: Cog, puzzle: Puzzle, hexagon: Hexagon };

export function GroupIcon({ symbol, className, color }: { symbol: string; className?: string; color?: string }) {
  const I = ICONS[symbol] ?? Hexagon;
  return <I className={className} color={color} aria-hidden />;
}
