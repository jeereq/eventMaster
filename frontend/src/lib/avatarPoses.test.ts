import assert from 'node:assert/strict';
import { test } from 'node:test';
import { length, normalize, sub } from './avatarMath.ts';
import { AVATAR_CLIPS, CLIPS_BY_SITUATION, avatarEyes, avatarFrame, buildAvatarPoseTable } from './avatarPoses.ts';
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

test('on danse les coudes près du corps, un bras levé au plus', () => {
  for (const sex of SEXES) {
    for (const id of CLIPS_BY_SITUATION.dancing) {
      for (let i = 0; i < 16; i += 1) {
        const { joints } = avatarFrame(sex, id, i / 16);
        // Angle du bras avec la verticale : 0 = le long du corps, 90 = à l'horizontale.
        const raised = ['l', 'r'].map((s) => {
          const arm = normalize(sub(joints[bone(`lowerarm_${s}`)], joints[bone(`upperarm_${s}`)]));
          return (Math.acos(-arm[1]) * 180) / Math.PI;
        });
        assert.ok(Math.max(...raised) < 100, `${sex} ${id} : bras à ${Math.max(...raised).toFixed(0)}°`);
        assert.ok(Math.min(...raised) < 60, `${sex} ${id} : les deux bras en l’air`);
        const feet = Math.abs(joints[bone('foot_l')][0] - joints[bone('foot_r')][0]);
        assert.ok(feet > 0.08 && feet < 0.4, `${sex} ${id} : pieds écartés de ${feet.toFixed(2)} m`);
      }
    }
  }
});

test('les mains se touchent quand on applaudit', () => {
  for (const sex of SEXES) {
    const gap = (u: number) => {
      const { joints } = avatarFrame(sex, 'dance4', u);
      return length(sub(joints[bone('hand_l')], joints[bone('hand_r')]));
    };
    assert.ok(gap(0) < 0.1 && gap(0.125) > 0.18, `${gap(0)} puis ${gap(0.125)}`);
  }
});
