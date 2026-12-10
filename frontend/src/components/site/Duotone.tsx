import type { CSSProperties } from 'react';
import { AUDIENCES } from '@/content/site/site';

/**
 * Photos teintées en deux tons dérivés de la couleur de leur vignette : un filtre SVG par couleur,
 * déclaré une fois dans l'en-tête du site et appelé par son identifiant.
 */

function hexToRgb(hex: string): [number, number, number] {
  const value = hex.trim().replace('#', '');
  const full = value.length === 3 ? value.split('').map((c) => c + c).join('') : value;
  const n = parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mix(color: [number, number, number], target: number, amount: number): number[] {
  return color.map((c) => (c + (target - c) * amount) / 255);
}

const filterId = (tile: string) => `duotone-${tile.replace('#', '').toLowerCase()}`;

const TILES = Array.from(new Set(AUDIENCES.map((a) => a.tile.toLowerCase())));

export function DuotoneDefs() {
  return (
    <svg className="duotone-defs" aria-hidden="true" focusable="false">
      {TILES.map((tile) => {
        const color = hexToRgb(tile);
        const dark = mix(color, 0, 0.12);
        const light = mix(color, 255, 0.62);
        const table = (i: number) => `${dark[i].toFixed(3)} ${light[i].toFixed(3)}`;
        return (
          <filter key={tile} id={filterId(tile)} colorInterpolationFilters="sRGB">
            <feColorMatrix type="saturate" values="0" />
            <feComponentTransfer>
              <feFuncR type="gamma" exponent="0.85" />
              <feFuncG type="gamma" exponent="0.85" />
              <feFuncB type="gamma" exponent="0.85" />
            </feComponentTransfer>
            <feComponentTransfer>
              <feFuncR type="table" tableValues={table(0)} />
              <feFuncG type="table" tableValues={table(1)} />
              <feFuncB type="table" tableValues={table(2)} />
            </feComponentTransfer>
          </filter>
        );
      })}
    </svg>
  );
}

export function DuotoneImg({ tile, src, className = 'aud__img' }: { tile: string; src: string; className?: string }) {
  const known = TILES.includes(tile.toLowerCase());
  return (
    <span className={className} style={{ '--tile': tile } as CSSProperties}>
      {/* eslint-disable-next-line @next/next/no-img-element -- vignette décorative teintée par un filtre SVG */}
      <img src={src} alt="" loading="lazy" style={known ? { filter: `url(#${filterId(tile)})` } : undefined} />
    </span>
  );
}
