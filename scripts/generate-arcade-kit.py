"""Original, deterministic island foley and warm percussion. 22kHz mono PCM.
Run from the repository root; no network, third-party recordings or speech.
"""
import math
import random
import struct
import wave
from pathlib import Path

RATE = 22050
OUT = Path('assets/arcade/kit')
OUT.mkdir(parents=True, exist_ok=True)
rng = random.Random(14)


def write(name, samples):
    with wave.open(str(OUT / (name + '.wav')), 'wb') as wav:
        wav.setparams((1, 2, RATE, 0, 'NONE', 'not compressed'))
        wav.writeframes(b''.join(struct.pack('<h', round(max(-.9, min(.9, v)) * 32767)) for v in samples))


def bell(t, frequency):
    return (math.sin(math.tau * frequency * t) * math.exp(-t * 15)
            + .3 * math.sin(math.tau * frequency * 2.76 * t) * math.exp(-t * 28)
            + .1 * math.sin(math.tau * frequency * 5.4 * t) * math.exp(-t * 45)) * min(1, t / .003)


# Eight C-major pentatonic notes, rendered at their true pitch, no time-stretch artifacts.
for step, semitone in enumerate([0, 2, 4, 7, 9, 12, 14, 16]):
    write(f'combo-{step}', [.32 * bell(i / RATE, 523.251 * 2 ** (semitone / 12)) for i in range(round(.24 * RATE))])

for name, length in [('lane', .09), ('land', .14), ('splash', .27), ('flap', .12), ('hop', .13), ('bonk', .2)]:
    samples = []
    low = 0
    for i in range(round(length * RATE)):
        t = i / RATE
        noise = rng.uniform(-1, 1)
        low = low * .8 + noise * .2
        envelope = min(1, t / .002) * (1 - t / length) ** 2
        if name in ('lane', 'flap'):
            value = (noise - low) * .20 + math.sin(math.tau * (900 * t - 1900 * t * t)) * .08
        elif name in ('land', 'bonk'):
            value = low * .34 + math.sin(math.tau * (130 * t - 160 * t * t)) * .25
        elif name == 'hop':
            value = math.sin(math.tau * (240 * t + 1000 * t * t)) * .28 + low * .09
        else:
            value = noise * .22 + low * .3 + math.sin(math.tau * 760 * t) * math.exp(-t * 30) * .08
        samples.append(value * envelope)
    write(name, samples)

# Eight-second seamless phrases: marimba, bass, shaker, woodblock and soft surf.
for name, root in [('reef-loop', 130.813), ('song-loop', 146.832)]:
    samples = []
    low = 0
    for i in range(8 * RATE):
        t = i / RATE
        beat = int(t / .25)
        phase = t % .25
        note = [0, 7, 12, 4, 9, 7, 4, 2, 0, 4, 7, 12, 9, 7, 2, 4][beat % 16]
        marimba = bell(phase, root * 2 * 2 ** (note / 12)) * .14
        bass_phase = t % .5
        bass = math.sin(math.tau * root * bass_phase) * math.exp(-bass_phase * 8) * .09
        noise = rng.uniform(-1, 1)
        low = .97 * low + .03 * noise
        shaker = (noise - low) * math.exp(-phase * 95) * .035
        wood = math.sin(math.tau * 1600 * phase) * math.exp(-phase * 150) * (.055 if beat % 4 == 2 else .015)
        surf = low * .025 * (1 - math.cos(math.tau * t / 8))
        # Small boundary fade guarantees no clicks when the PCM file loops.
        edge = min(1, t / .006, (8 - t) / .012)
        samples.append((marimba + bass + shaker + wood + surf) * edge)
    write(name, samples)
