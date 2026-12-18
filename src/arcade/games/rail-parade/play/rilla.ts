/**
 * Rilla, the Guam rail, walking right behind the child's Islander in the outfit chosen for the
 * round (spec: Rilla and outfits). The garden draws her; her outfits and look belong to p1.07, and
 * her cheer (p1.06) is laid over her walk here.
 */
import type { OutfitId } from '../../../progress';
import type { ParadeState } from '../parade/engine';
import type { RailGarden } from '../three/GardenWorld';
import { CHEER_SECONDS, cheerPose, type CheerPose } from './cheers';

export class Rilla {
  /** Seconds into her cheer, or null while she is not cheering. */
  private cheering: number | null = null;
  private readonly pose: CheerPose = { lift: 0, tilt: 0, roll: 0 };

  constructor(private readonly garden: RailGarden, outfit: OutfitId) {
    garden.setOutfit(outfit);
  }
  /** She cheers from the next frame; a new cheer starts her over. */
  cheer() {
    this.cheering = 0;
  }
  get cheerAge() {
    return this.cheering;
  }
  /** After the garden has walked her this frame. `dt` is 0 while paused or held, which holds the cheer. */
  update(_s: ParadeState, dt: number, reduced: boolean) {
    if (this.cheering === null) return;
    const p = cheerPose(this.cheering, reduced, this.pose), body = this.garden.rilla;
    body.position.y += p.lift;
    body.rotation.x += p.tilt;
    body.rotation.z += p.roll;
    body.updateMatrixWorld(true);
    this.cheering += Math.max(0, dt);
    if (this.cheering >= CHEER_SECONDS) this.cheering = null;
  }
  dispose() {}
}
