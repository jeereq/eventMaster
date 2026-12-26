import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { FLUIDITY_SCENES, fluidityReport, fluidityVerdict, looksCappedAt30, summarizeFrames, type FluidityResult } from './fluidityTest.ts';
import { applyRoomTemplate } from './roomLayoutUtils.ts';

const steady = (fps: number, seconds: number) => Array.from({ length: fps * seconds }, () => 1000 / fps);

describe('test de fluidité', () => {
  it('chaque scène du test existe dans les modèles', () => {
    for (const scene of FLUIDITY_SCENES) assert.ok(applyRoomTemplate(scene.id), scene.id);
  });

  it('mesure une cadence régulière', () => {
    const m = summarizeFrames(steady(60, 10))!;
    assert.equal(m.fps, 60);
    assert.equal(m.slowFps, 60);
    assert.equal(m.longestMs, 17);
  });

  it('fait ressortir les saccades cachées par la moyenne', () => {
    // Neuf secondes à 60 images/s, puis une seconde à 5 images/s.
    const m = summarizeFrames([...steady(60, 9), ...steady(5, 1)])!;
    assert.ok(m.fps > 50);
    assert.equal(m.slowFps, 5);
    assert.equal(fluidityVerdict(m), 'jerky');
  });

  it('ne conclut rien sans images', () => {
    assert.equal(summarizeFrames([]), null);
    assert.equal(summarizeFrames([16]), null);
  });

  it('classe les cadences', () => {
    assert.equal(fluidityVerdict({ fps: 59, slowFps: 40 }), 'smooth');
    assert.equal(fluidityVerdict({ fps: 32, slowFps: 20 }), 'fair');
    assert.equal(fluidityVerdict({ fps: 20, slowFps: 10 }), 'jerky');
    assert.equal(fluidityVerdict({ fps: 9, slowFps: 4 }), 'slow');
  });

  it('reconnaît un téléphone bridé à 30 images par seconde', () => {
    const at = (fps: number): FluidityResult => ({ sceneId: 'banquet-honor', loadS: 2, ok: true, measure: summarizeFrames(steady(fps, 5))! });
    assert.equal(looksCappedAt30([at(30), at(30)]), true);
    assert.equal(looksCappedAt30([at(30), at(60)]), false);
    assert.equal(looksCappedAt30([]), false);
  });

  it('écrit un rapport lisible, échecs compris', () => {
    const text = fluidityReport(
      [
        { sceneId: 'banquet-honor', loadS: 3.21, ok: true, measure: { fps: 58.4, slowFps: 41, longestMs: 38 } },
        { sceneId: 'beach-wedding', loadS: 9, ok: false, reason: 'page fermée' },
      ],
      { userAgent: 'UA', gpu: 'Apple GPU', screen: '390 × 844, densité 3', reducedMotion: false },
    );
    assert.match(text, /Banquet : 58,4 images\/s, 41,0 au plus lent, pause max 38 ms, chargement 3,2 s \(fluide\)/);
    assert.match(text, /Mariage à la plage : échec \(page fermée\)/);
    assert.doesNotMatch(text, /Animations réduites/);
  });
});
