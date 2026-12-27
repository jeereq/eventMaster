/**
 * Travée d’une façade romaine : arc en plein cintre, pilastres et corniche, peints dans une image
 * répétée le long du mur. Un amphithéâtre de 420 m de tour garde ainsi un maillage léger.
 */
import * as THREE from 'three';

const W = 512;
const H = 1024;
const STONE = '/floors/gen/wall-stone.jpg';

function paint(canvas: HTMLCanvasElement, stone: HTMLImageElement | null) {
  const c = canvas.getContext('2d');
  if (!c) return;
  c.fillStyle = '#cdb68d';
  c.fillRect(0, 0, W, H);
  if (stone) {
    c.globalCompositeOperation = 'overlay';
    c.globalAlpha = 0.75;
    c.drawImage(stone, 0, 0, W, W);
    c.drawImage(stone, 0, W, W, W);
    c.globalAlpha = 1;
    c.globalCompositeOperation = 'source-over';
  }
  // Assises de grand appareil.
  c.strokeStyle = 'rgba(70,52,28,0.22)';
  c.lineWidth = 2;
  for (let y = 0, k = 0; y < H; y += 46, k += 1) {
    c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke();
    for (let x = k % 2 ? 0 : 64; x < W; x += 128) { c.beginPath(); c.moveTo(x, y); c.lineTo(x, y + 46); c.stroke(); }
  }
  const [x0, x1, foot, spring] = [118, 394, H - 40, 400];
  const mid = (x0 + x1) / 2;
  const r = (x1 - x0) / 2;
  const arch = (grow: number) => {
    c.beginPath();
    c.moveTo(x0 - grow, foot);
    c.lineTo(x0 - grow, spring);
    c.arc(mid, spring, r + grow, Math.PI, 0);
    c.lineTo(x1 + grow, foot);
    c.closePath();
  };
  // Claveaux clairs autour de la baie.
  arch(34); c.fillStyle = 'rgba(244,228,190,0.42)'; c.fill();
  c.strokeStyle = 'rgba(70,50,25,0.4)'; c.lineWidth = 2;
  for (let i = 0; i <= 14; i += 1) {
    const a = Math.PI + (Math.PI * i) / 14;
    c.beginPath(); c.moveTo(mid + Math.cos(a) * r, spring + Math.sin(a) * r); c.lineTo(mid + Math.cos(a) * (r + 34), spring + Math.sin(a) * (r + 34)); c.stroke();
  }
  // Baie profonde : intrados éclairé d’un côté, galerie sombre au fond.
  arch(0); c.save(); c.clip();
  const depth = c.createLinearGradient(x0, 0, x1, 0);
  depth.addColorStop(0, '#80684a'); depth.addColorStop(0.2, '#3a2d1f'); depth.addColorStop(0.75, '#241b12'); depth.addColorStop(1, '#5a4630');
  c.fillStyle = depth; c.fillRect(x0, 0, x1 - x0, H);
  const down = c.createLinearGradient(0, spring - r, 0, foot);
  down.addColorStop(0, 'rgba(0,0,0,0.5)'); down.addColorStop(0.5, 'rgba(0,0,0,0)'); down.addColorStop(1, 'rgba(190,150,100,0.25)');
  c.fillStyle = down; c.fillRect(x0, 0, x1 - x0, H);
  c.restore();
  // Demi-colonne engagée, partagée entre deux travées.
  for (const x of [0, W]) {
    const g = c.createLinearGradient(x - 40, 0, x + 40, 0);
    g.addColorStop(0, 'rgba(60,42,20,0.5)'); g.addColorStop(0.25, 'rgba(240,222,180,0.25)'); g.addColorStop(0.5, 'rgba(255,240,205,0.6)'); g.addColorStop(0.8, 'rgba(120,92,55,0.35)'); g.addColorStop(1, 'rgba(50,34,15,0.55)');
    c.fillStyle = g; c.fillRect(x - 38, 96, 76, H - 96);
    c.fillStyle = 'rgba(250,234,198,0.6)'; c.fillRect(x - 50, 96, 100, 30);
    c.fillRect(x - 48, H - 44, 96, 44);
  }
  // Corniche et son ombre portée.
  c.fillStyle = 'rgba(250,234,198,0.65)'; c.fillRect(0, 0, W, 26);
  c.fillStyle = 'rgba(214,190,146,0.8)'; c.fillRect(0, 26, W, 38);
  const shade = c.createLinearGradient(0, 64, 0, 130);
  shade.addColorStop(0, 'rgba(40,26,10,0.55)'); shade.addColorStop(1, 'rgba(40,26,10,0)');
  c.fillStyle = shade; c.fillRect(0, 64, W, 66);
}

let texture: THREE.CanvasTexture | null = null;

/** `onReady` redessine la vue quand le grain de la pierre est chargé. */
export function arcadeTexture(onReady: () => void): THREE.CanvasTexture | null {
  if (texture || typeof document === 'undefined') return texture;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  paint(canvas, null);
  const made = new THREE.CanvasTexture(canvas);
  made.wrapS = THREE.RepeatWrapping;
  made.wrapT = THREE.RepeatWrapping;
  made.colorSpace = THREE.SRGBColorSpace;
  made.anisotropy = 16;
  texture = made;
  const img = new Image();
  img.onload = () => {
    paint(canvas, img);
    made.needsUpdate = true;
    onReady();
  };
  img.src = STONE;
  return texture;
}
