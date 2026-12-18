/**
 * Coco's launcher and basket designs (spec: "Launchers (Coco) and outfits"). Each saved outfit id maps
 * one to one to its launcher design, so every unlocked or chosen outfit carries over intact and the
 * child's Islander keeps their own look.
 */
import type { OutfitId } from '../../../progress';
import type { LauncherDesignId } from '../three/launcher';

export function launcherFor(outfit: OutfitId): LauncherDesignId {
  return outfit;
}
