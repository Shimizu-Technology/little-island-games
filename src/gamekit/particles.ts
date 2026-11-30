import { clamp, nextSeed, type Draw2D } from './draw2d';
export type ParticleKind = 'feather' | 'juice' | 'dust' | 'splash' | 'sparkle' | 'debris';
export type Particle = { life: number; duration: number; x: number; y: number; vx: number; vy: number; radius: number; rotation: number; spin: number; gravity: number; color: string; kind: ParticleKind };
export type ParticlePool = { particles: Particle[]; cursor: number; seed: number };
/** Allocate once, outside the frame loop. Emission, stepping and drawing reuse every slot. */
export function createParticlePool(capacity = 80, seed = 1): ParticlePool {
  'worklet';
  return { cursor: 0, seed, particles: Array.from({ length: Math.round(clamp(capacity, 64, 96)) }, () => ({ life: 0, duration: 1, x: 0, y: 0, vx: 0, vy: 0, radius: 0, rotation: 0, spin: 0, gravity: 0, color: '', kind: 'dust' as ParticleKind })) };
}
export function burst(pool: ParticlePool, kind: ParticleKind, x: number, y: number, count = 12, color = '#ffd26f') {
  'worklet';
  const size = pool.particles.length;
  for (let i = 0; i < Math.min(size, Math.max(0, count)); i++) {
    const p = pool.particles[pool.cursor];
    pool.cursor = (pool.cursor + 1) % size;
    pool.seed = nextSeed(pool.seed); const a = pool.seed / 4294967296;
    pool.seed = nextSeed(pool.seed); const b = pool.seed / 4294967296;
    const angle = kind === 'splash' ? -Math.PI * (.15 + a * .7) : a * Math.PI * 2;
    const speed = kind === 'dust' ? 15 + b * 35 : 45 + b * 100;
    p.life = p.duration = .25 + b * .5; p.x = x; p.y = y;
    p.vx = Math.cos(angle) * speed; p.vy = Math.sin(angle) * speed;
    p.radius = 1.5 + b * 3; p.rotation = a * Math.PI; p.spin = (b - .5) * 10;
    p.gravity = kind === 'feather' ? 35 : kind === 'dust' ? -12 : 210;
    p.color = color; p.kind = kind;
  }
}
export function stepParticles(pool: ParticlePool, dt: number) {
  'worklet';
  const h = clamp(dt, 0, .1);
  for (let i = 0; i < pool.particles.length; i++) {
    const p = pool.particles[i];
    if (p.life <= 0) continue;
    p.life = Math.max(0, p.life - h);
    p.x += p.vx * h; p.y += p.vy * h + .5 * p.gravity * h * h;
    p.vy += p.gravity * h; p.rotation += p.spin * h;
  }
}
export function drawParticles(ctx: Draw2D, pool: ParticlePool) {
  'worklet';
  for (let i = 0; i < pool.particles.length; i++) {
    const p = pool.particles[i];
    if (p.life <= 0) continue;
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rotation); ctx.alpha(p.life / p.duration);
    if (p.kind === 'feather') ctx.fillOval(-p.radius, -p.radius / 2, p.radius * 2, p.radius, p.color);
    else if (p.kind === 'debris') ctx.fillRect(-p.radius, -p.radius, p.radius * 2, p.radius, p.color);
    else if (p.kind === 'sparkle') {
      ctx.strokeLine(-p.radius, 0, p.radius, 0, p.color, 1.5);
      ctx.strokeLine(0, -p.radius, 0, p.radius, p.color, 1.5);
    } else ctx.fillCircle(0, 0, p.radius, p.color);
    ctx.restore();
  }
}
