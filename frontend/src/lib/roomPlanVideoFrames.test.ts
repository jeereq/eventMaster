import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  ROOM_VIDEO_FRAMES_MAX,
  ROOM_VIDEO_FRAMES_MIN,
  frameSignature,
  pickRoomVideoFrames,
  roomVideoScanTimes,
  type RoomVideoCandidate,
} from './roomPlanVideoFrames.ts';

/** Vue de la salle : une bande claire dont la position dépend de l’endroit filmé. */
function view(place: number, t: number, sharpness = 10, brightness = 90): RoomVideoCandidate {
  const gray = new Float32Array(90 * 160);
  for (let y = 0; y < 160; y += 1) {
    for (let x = 0; x < 90; x += 1) gray[y * 90 + x] = Math.floor(y / 10) === place % 16 || Math.floor(x / 10) === place % 9 ? 220 : 40;
  }
  return { t, sharpness, brightness, signature: frameSignature(gray, 90, 160) };
}

describe('choix des images d’une vidéo de salle', () => {
  it('parcourt toute la vidéo, 90 secondes au plus', () => {
    const times = roomVideoScanTimes(25.5);
    assert.ok(times.length > 60 && times.length <= 90);
    assert.equal(times[0], 0);
    assert.ok(times[times.length - 1] > 25 && times[times.length - 1] < 25.5);
    const long = roomVideoScanTimes(400);
    assert.equal(long.length, 90);
    assert.ok(long[long.length - 1] < 90);
    assert.ok(roomVideoScanTimes(Number.NaN).length >= ROOM_VIDEO_FRAMES_MIN);
  });

  it('ne reprend pas dix fois la même vue quand la caméra s’arrête', () => {
    // 10 s immobiles, puis 6 s de tour rapide : à intervalle fixe, le tour n’avait que 3 ou 4 images.
    const still = Array.from({ length: 20 }, (_, i) => view(0, i * 0.5));
    const turn = Array.from({ length: 12 }, (_, i) => view(i + 1, 10 + i * 0.5));
    const picked = pickRoomVideoFrames([...still, ...turn]);
    assert.equal(picked.filter((c) => c.t >= 10).length, 12);
    assert.equal(picked.filter((c) => c.t < 10).length, 1);
    for (let i = 1; i < picked.length; i += 1) assert.ok(picked[i].t > picked[i - 1].t);
  });

  it('préfère l’image nette parmi ses voisines, et écarte le noir', () => {
    const picked = pickRoomVideoFrames([
      view(0, 0, 50, 4),
      ...Array.from({ length: 24 }, (_, i) => view(Math.floor(i / 2), 1 + i * 0.5, i % 2 ? 12 : 3)),
    ]);
    assert.ok(picked.every((c) => c.t !== 0));
    assert.ok(picked.every((c) => c.sharpness === 12));
  });

  it('ne dépasse pas le maximum, et garde un minimum d’images', () => {
    const many = Array.from({ length: 80 }, (_, i) => view(i, i * 0.5));
    assert.ok(pickRoomVideoFrames(many).length <= ROOM_VIDEO_FRAMES_MAX);
    const still = Array.from({ length: 40 }, (_, i) => view(3, i * 0.5));
    assert.equal(pickRoomVideoFrames(still).length, ROOM_VIDEO_FRAMES_MIN);
    assert.deepEqual(pickRoomVideoFrames([]), []);
  });
});
