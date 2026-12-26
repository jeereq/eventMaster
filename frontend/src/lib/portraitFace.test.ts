import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { DEFAULT_PORTRAIT_FACE, locatePortraitFace, readFaceCascade } from './portraitFace.ts';

const file = readFileSync(new URL('../../public/avatars/visages.bin', import.meta.url));
const cascade = readFaceCascade(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer);

/** Visage d'un de nos avatars, 48 × 48 pixels en niveaux de gris : yeux vers (0,50 ; 0,41). */
const FACE = Buffer.from(
  '//////////////////////77/f/////////////7/f/////////////////////////////////////////+/P///+nMrpaLk6TB2/////z+//////////////////////////////////////3//+2cSRQDAAAA' +
  'AAEGEDh/2v///f///////////////////////////////////f/wiiAAARMiLi4tJykvLSIQFm3h//z////////////////////////////////8/8AnAAMPExwqJhoeEQsQFyMxLAofz//8////////////////' +
  '//////////////3/0g0ACQUDAwgWGhESCwYIBwgKGy0WG87//f///////////////////////////v3qJwAFAAABAgUKEQwJBQUGBwcHCxQeCh/l/v7//////////////////////////f9XAAQAAAABAgQNFQgL' +
  'BgQEBAkHCA4NFACT//v////////////////////////+/+wMAQEAAAEBBAgTFxQSCwsHCg8JBQcHCQFM//3////////////////////////8/7YAAgAAAQIBBAkSFhgRDQ8MGxAMCQUEBAES5v/+////////////' +
  '///////////7/3gABAAAAgIBAgkRGykfFxQgIg8OCgwIAQMAtP/8///////////////////////8/1AAAwAAAwUBAwUOHjlGVjkmGRcWCQYCAgQAkv/7///////////////////////+/zgABAQDBwYGFyAoRFto' +
  'dGtYPzERBAIAAQUAbv/7//////////////////////7//SoAAwMIBwQSJjdHU2J1h5SIdVYpBwADAgcAaP/7///////////////////////9/0EAAwEHCAwcJjRCSlx7mJyDa1lKMQgJCAgAfv/7////////////' +
  '///////////8/1wABQEDChQcJTQ/S197l6GLbFdIQh4LCQwAmf/7///////////////////////7/5EABwQDCBEbJjVBTV9tf4+MclpGQCIICwwFzv/9///////////////////////9/88BBAQLChEaJjQ7Qk9b' +
  'X2FeXVlGQCkUDwkr+f7////////////////////////+//klBgoEDhQWFBAOESA8RCsVFBwyPjgSFwVx//v/////////////////////////+/93ABoHDxkPCBIPCwIiPAwOEBseQTkXGgHH//z/////////////' +
  '/////////////v7mGwgPDhwaGVYQURsyUTU3EWowTD4lAIP//P////////////////////////////z/mgAXER0uJBshPTZLcV1HLDVNUkktKfv+/v////////////////////////////7+8iERFxgwQ0NBQjNR' +
  'elpwbXZnTEcXgf/7///////////////////////////////7/2IfIxEfOT9HOylVg11hd2dUREQywv78///////////////////////////////8/sYwCxAVJDVDPSEmOEZgbFlCOh1d+f//////////////////' +
  '///////////////+//WVORcPFSM3QTswPWRuaUY5L3GQ9v/+///////////////////////////////+/+Ps/18AExcjMT1KcHNhVEItR/+z4v/+///////////////////////////////9/9LU/tUQDxMXJTMz' +
  'N0ZHP0Ego/246f/+//////////////////////////////////Lz/P+FABIQFjJGSE89OSo/9v7+/////////////////////////////////////////v31NwUPDQkLDRImKxiz//z/////////////////////' +
  '//////////////////////v/hQAQDQ8dIB8iDmj/+/////////////////////////////////////////////v+lgARCwsVGxcZE5r+/P////////////////////////////////////////////r8nQASCwoH' +
  'CRImIpr9/P///////////////////////////////////////////f3/eAITDg8UHCgzKIX/+vz+/////////////////////////////////////vz+//ueIBITDxcgJi83Oki1///7/f//////////////////' +
  '///////////+/f38///6xEICHh0bGCAnLDhAREkla97///3+///////////////////////+/f7/////7aFcRYMxKignKCgvNkRLTVM/PWOX3////f3+/v////////////////3////y38SkWTlAU2U3NTEwNjU7' +
  'RFNWWl1Xa2VYYJ/1//////79///////////+/P/tm3JhVUo8Rk5SSTI8QTs7RkxTW2dnZGJkY2VnZFh3mr3g+P///f7/////+/r6/7lbSFNcZW5gTE9USUBGSklKVFxoeIuHeGtkbWZlZmlfWFhhdIvL//n6+vr6' +
  '+fn8h0FTYGJlZWdYTVJTRURJSk1RWWR0hZiYi31uZmdmaGhoamtqZl1asP/6+fr6+P+QO1hcXGBhX2VXUVRTRkVJS09WYG18hpSbkIN4bWVmaGhnZ2lscXZtVp37+vr6/6MyT1NUV1pdZXZXUFRSRUVKTlNbaHJ8' +
  'hZCblYN2cGVnZ2dpbHF3e4ODdFKh//j62jY/SEtNUlRbcn1SUVVSSElMUVhha3F6g4yYmImBcGVnaGRre4aMkJaZi29a2/73gCpBQUNIS05WbXFPU1dRSElOVl5jaXB5gYqWmZSTcmRmZ2FgfJaZnJyclHpWgPr5' +
  'MTE9Pz5ARElUZF1MVFdQSElQWV5jaXB5gYeVm5mXcWRmZ2dleZOSkIyHgnRhS8v/JjM7Pj07PEFOW09LU1hQSktTW19jaXB2fIGTnp2ZbWVnZm56gH14c29qa2leSYP9KDE4PD06NjlEU0lNU1dOSk1WXGBkam1x' +
  'dXuQnqCYaWZmZWp/fGBaWFdZYGFZTVrt',
  'base64',
);

/** Agrandit le visage dans une image RVBA de 200 pixels, décalé et à l'échelle voulue. */
function photo(scale: number, dx: number, dy: number): Uint8Array {
  const out = new Uint8Array(200 * 200 * 4).fill(255);
  for (let y = 0; y < 200; y += 1) {
    for (let x = 0; x < 200; x += 1) {
      const u = ((x / 200 - dx) / scale) * 48 - 0.5;
      const v = ((y / 200 - dy) / scale) * 48 - 0.5;
      if (u < 0 || v < 0 || u >= 47 || v >= 47) continue;
      const i = Math.floor(u);
      const j = Math.floor(v);
      const at = (a: number, b: number) => FACE[b * 48 + a];
      const g = (at(i, j) * (i + 1 - u) + at(i + 1, j) * (u - i)) * (j + 1 - v) + (at(i, j + 1) * (i + 1 - u) + at(i + 1, j + 1) * (u - i)) * (v - j);
      out.set([Math.min(255, g * 1.25), g, g * 0.8, 255], (y * 200 + x) * 4);
    }
  }
  return out;
}

test('les yeux sont trouvés, où que soit le visage dans la photo', () => {
  for (const [scale, dx, dy] of [[1, 0, 0], [0.7, 0.2, 0.05], [0.8, 0, 0.2]]) {
    const face = locatePortraitFace(cascade, photo(scale, dx, dy), 200, 200);
    assert.ok(face.skin, 'visage trouvé');
    assert.ok(Math.abs(face.x - (dx + 0.5 * scale)) < 0.05, `milieu ${face.x}`);
    assert.ok(Math.abs(face.y - (dy + 0.41 * scale)) < 0.05, `yeux ${face.y}`);
    assert.ok(Math.abs(face.eyes - 0.16 * scale) < 0.05, `écart ${face.eyes}`);
    assert.ok(face.skin[0] > face.skin[2], 'teinte chaude');
  }
});

test('sans visage, on suppose un portrait bien centré', () => {
  assert.deepEqual(locatePortraitFace(cascade, new Uint8Array(200 * 200 * 4).fill(128), 200, 200), DEFAULT_PORTRAIT_FACE);
});
