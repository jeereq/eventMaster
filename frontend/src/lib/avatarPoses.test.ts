import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AVATAR_CLIPS, avatarEyes, avatarFrame, buildAvatarPoseTable } from './avatarPoses.ts';
import { AVATAR_BONES } from './avatarSkeleton.ts';

const bone = (name: string) => (AVATAR_BONES as readonly string[]).indexOf(name);
const SEXES = ['female', 'male'] as const;

test('chaque boucle se referme sans saut', () => {
  for (const sex of SEXES) {
    for (const clip of AVATAR_CLIPS) {
      const a = avatarFrame(sex, clip.id, 0);
      const b = avatarFrame(sex, clip.id, 1);
      a.joints.forEach((p, i) => p.forEach((v, k) => assert.ok(Math.abs(v - b.joints[i][k]) < 1e-6, `${sex} ${clip.id} os ${i}`)));
    }
  }
});

test('les pieds touchent le sol, les yeux sont à hauteur humaine', () => {
  for (const sex of SEXES) {
    for (const clip of AVATAR_CLIPS) {
      for (const u of [0, 0.3, 0.7]) {
        const { joints } = avatarFrame(sex, clip.id, u);
        const low = Math.min(joints[bone('foot_l')][1], joints[bone('foot_r')][1]);
        assert.ok(low > 0.04 && low < 0.14, `${sex} ${clip.id} : ${low}`);
        const eyes = avatarEyes(sex, clip.id, u).position[1];
        const seated = /^(lap|table|talk)/.test(clip.id);
        assert.ok(seated ? eyes > 1.05 && eyes < 1.4 : eyes > 1.35 && eyes < 1.8, `${sex} ${clip.id} : ${eyes}`);
      }
    }
  }
});

test('à table, les mains se posent sur le plateau sans le traverser', () => {
  for (const sex of SEXES) {
    const { joints } = avatarFrame(sex, 'table', 0.4);
    for (const side of ['l', 'r']) {
      const wrist = joints[bone(`hand_${side}`)];
      assert.ok(wrist[1] > 0.755 && wrist[1] < 0.84, `poignet ${wrist[1]}`);
      assert.ok(wrist[2] > 0.25);
    }
  }
});

test('la table des poses ne contient que des nombres valides', () => {
  const poses = buildAvatarPoseTable();
  assert.equal(poses.data.length, poses.width * poses.height * 4);
  assert.ok(poses.data.every(Number.isFinite));
  assert.notEqual(poses.rowOf('female', 'dance'), poses.rowOf('male', 'dance'));
});
