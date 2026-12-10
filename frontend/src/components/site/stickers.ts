import { WHATSAPP_PATH } from "./whatsappPath";
import { LOGO_PETALS, LOGO_STAR, QR_MODULES } from "./stickerPaths";

/**
 * Autocollants du pied de page. Chaque dessin a une découpe blanche (comme un vrai autocollant)
 * et sa forme physique : « box » pour un rectangle aux coins arrondis, « circle » pour un disque.
 * x, bottom et angle donnent la pose de repos, utilisée sans animation (mouvements réduits) et
 * comme point de départ horizontal de la chute.
 */
type Sticker = {
  id: string;
  width: number;
  shape: "box" | "circle";
  x: number;
  bottom: number;
  angle: number;
  /** Autocollant avec du texte : il peut pencher mais jamais se retourner. */
  text?: boolean;
  svg: string;
};

const SERIF = "var(--font-serif), Georgia, serif";
const SANS = "var(--font-body), Helvetica Neue, Arial, sans-serif";
const CUT = 'fill="#fff" stroke="#fff" stroke-linejoin="round"';
/** Couleurs officielles du logo (frontend/src/lib/brandLogo.ts) : jamais modifiées sur le site. */
const LOGO_GREEN = "#31714c";
const LOGO_MINT = "#6ee6b6";

const svg = (viewBox: string, body: string) =>
  `<svg viewBox="${viewBox}" xmlns="http://www.w3.org/2000/svg" focusable="false">${body}</svg>`;

const logo = svg(
  "-48 -48 608 608",
  `<path d="${LOGO_PETALS}" ${CUT} stroke-width="72"/><path d="${LOGO_STAR}" ${CUT} stroke-width="72"/>
   <path d="${LOGO_PETALS}" fill="${LOGO_GREEN}"/><path d="${LOGO_STAR}" fill="${LOGO_MINT}"/>`,
);

const wordmark = svg(
  "-14 -14 468 138",
  `<text x="220" y="80" text-anchor="middle" textLength="404" lengthAdjust="spacingAndGlyphs" style="font-family:${SERIF}" font-weight="600" font-size="78" ${CUT} stroke-width="26">EventMaster</text>
   <text x="220" y="80" text-anchor="middle" textLength="404" lengthAdjust="spacingAndGlyphs" style="font-family:${SERIF}" font-weight="600" font-size="78" fill="#14201e">EventMaster</text>`,
);

const jourJ = svg(
  "-10 -10 260 140",
  `<rect width="240" height="120" rx="22" ${CUT} stroke-width="16"/>
   <rect x="8" y="8" width="224" height="104" rx="16" fill="#ffe680"/>
   <text x="120" y="82" text-anchor="middle" style="font-family:${SERIF}" font-style="italic" font-weight="600" font-size="60" fill="#012b24">Jour J</text>`,
);

const TICKET =
  "M14 0H188A12 12 0 0 0 212 0H286A14 14 0 0 1 300 14V126A14 14 0 0 1 286 140H212A12 12 0 0 0 188 140H14A14 14 0 0 1 0 126V14A14 14 0 0 1 14 0Z";
const ticket = svg(
  "-12 -12 324 164",
  `<path d="${TICKET}" ${CUT} stroke-width="20"/>
   <path d="${TICKET}" fill="#f3c0fa"/>
   <path d="M200 20V120" stroke="#7a2d84" stroke-width="3" stroke-dasharray="7 7" stroke-linecap="round"/>
   <text x="30" y="50" style="font-family:${SANS}" font-weight="600" font-size="19" fill="#5b1f63">Billet</text>
   <text x="26" y="112" style="font-family:${SERIF}" font-weight="600" font-size="64" fill="#2a0a2e">VIP</text>
   <g transform="translate(223 38) scale(3)" fill="#2a0a2e"><path d="${QR_MODULES}"/></g>`,
);

const BUBBLE =
  "M30 0H210A30 30 0 0 1 240 30V82A30 30 0 0 1 210 112H86L46 150L54 112H30A30 30 0 0 1 0 82V30A30 30 0 0 1 30 0Z";
const mbote = svg(
  "-12 -12 264 176",
  `<path d="${BUBBLE}" ${CUT} stroke-width="20"/>
   <path d="${BUBBLE}" fill="#2c5a45"/>
   <text x="120" y="74" text-anchor="middle" style="font-family:${SERIF}" font-style="italic" font-weight="600" font-size="54" fill="#fff">Mbote !</text>`,
);

const invitation = svg(
  "-12 -12 384 116",
  `<rect width="360" height="92" rx="46" ${CUT} stroke-width="20"/>
   <rect width="360" height="92" rx="46" fill="#ee6c2f"/>
   <circle cx="46" cy="46" r="32" fill="#25d366"/>
   <path d="${WHATSAPP_PATH}" fill="#fff" transform="translate(27 27) scale(1.6)"/>
   <text x="94" y="56" textLength="240" lengthAdjust="spacingAndGlyphs" style="font-family:${SANS}" font-weight="600" font-size="27" fill="#fff">Invitation envoyée</text>`,
);

const stamp = svg(
  "-10 -10 220 220",
  `<circle cx="100" cy="100" r="100" ${CUT} stroke-width="16"/>
   <circle cx="100" cy="100" r="92" fill="#b3d6f6"/>
   <circle cx="100" cy="100" r="82" fill="none" stroke="#12355b" stroke-width="3"/>
   <circle cx="100" cy="100" r="46" fill="none" stroke="#12355b" stroke-width="3"/>
   <path id="sticker-stamp-ring" d="M100 100m-64 0a64 64 0 1 1 128 0a64 64 0 1 1-128 0" fill="none"/>
   <text style="font-family:${SANS}" font-weight="600" font-size="15" fill="#12355b"><textPath href="#sticker-stamp-ring" textLength="398" lengthAdjust="spacing">Présence confirmée · Présence confirmée ·</textPath></text>
   <path d="M80 101L95 116L122 86" fill="none" stroke="#12355b" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/>`,
);

const qr = svg(
  "-12 -12 194 234",
  `<rect width="170" height="210" rx="18" ${CUT} stroke-width="20"/>
   <g transform="translate(22 20) scale(6)" fill="#14201e"><path d="${QR_MODULES}"/></g>
   <rect x="22" y="162" width="126" height="34" rx="17" fill="#2c5a45"/>
   <path d="M50 179l6 6 11-12" fill="none" stroke="#fff" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>
   <text x="76" y="185" style="font-family:${SANS}" font-weight="600" font-size="17" fill="#fff">Scanné</text>`,
);

const coin = svg(
  "-10 -10 170 170",
  `<circle cx="75" cy="75" r="75" ${CUT} stroke-width="16"/>
   <circle cx="75" cy="75" r="68" fill="#f6d54a"/>
   <circle cx="75" cy="75" r="55" fill="none" stroke="#b58a00" stroke-width="3"/>
   <text x="75" y="95" text-anchor="middle" style="font-family:${SERIF}" font-weight="700" font-size="56" fill="#5a3a00">FC</text>`,
);

export const STICKERS: Sticker[] = [
  { id: "invitation", width: 330, shape: "box", x: 13, bottom: 18, angle: -7, text: true, svg: invitation },
  { id: "logo", width: 170, shape: "circle", x: 21, bottom: 120, angle: 12, svg: logo },
  { id: "jour-j", width: 210, shape: "box", x: 31, bottom: 40, angle: -15, text: true, svg: jourJ },
  { id: "wordmark", width: 360, shape: "box", x: 47, bottom: 8, angle: -3, text: true, svg: wordmark },
  { id: "mbote", width: 210, shape: "box", x: 50, bottom: 118, angle: 8, text: true, svg: mbote },
  { id: "stamp", width: 180, shape: "circle", x: 63, bottom: 26, angle: -12, text: true, svg: stamp },
  { id: "coin", width: 120, shape: "circle", x: 70, bottom: 170, angle: 14, text: true, svg: coin },
  { id: "ticket", width: 270, shape: "box", x: 79, bottom: 22, angle: 7, text: true, svg: ticket },
  { id: "qr", width: 140, shape: "box", x: 91, bottom: 30, angle: -9, text: true, svg: qr },
];

export function renderStickers(): string {
  return STICKERS.map(
    (s) =>
      `<span class="sticker" data-sticker="${s.id}" data-shape="${s.shape}"${s.text ? " data-text" : ""} style="--w:${s.width}px;--x:${s.x}%;--bottom:${s.bottom}px;--angle:${s.angle}deg">${s.svg}</span>`,
  ).join("");
}

/**
 * Mini-autocollants de l'ouverture : objets de fête au même style que le pied de page (découpe
 * blanche, couleurs pleines), plus quelques confettis sans découpe. Trois tailles pour la
 * profondeur ; leur position est réglée dans styles.css, autour du texte et jamais dessous.
 */
const DIE = 'fill="#fff" stroke="#fff" stroke-linejoin="round" stroke-linecap="round"';

const FLUTE_BOWL = "M10 4h20l-1.5 24c-.5 7-4.5 11-8.5 11s-8-4-8.5-11z";
const flute = svg(
  "-5 -5 50 80",
  `<g ${DIE} stroke-width="8"><path d="${FLUTE_BOWL}"/><path d="M18.5 37h3v21h-3z"/><rect x="8" y="58" width="24" height="6" rx="3"/></g>
   <path d="${FLUTE_BOWL}" fill="#dcefe9" stroke="#a9cec4" stroke-width="1.2"/>
   <path d="M11.2 13h17.6l-.9 15c-.4 5.5-3.6 9-7.9 9s-7.5-3.5-7.9-9z" fill="#f6c945"/>
   <path d="M11.2 13h17.6l-.2 3.2H11.4z" fill="#fff1bd"/>
   <circle cx="16.5" cy="22" r="1.5" fill="#fff6d1"/><circle cx="22.5" cy="27" r="1.2" fill="#fff6d1"/><circle cx="19" cy="32" r="1" fill="#fff6d1"/>
   <path d="M18.5 37h3v21h-3z" fill="#bfdcd4"/><rect x="8" y="58" width="24" height="6" rx="3" fill="#bfdcd4"/>
   <path d="M14 7.5l-.8 13" stroke="#fff" stroke-width="2" stroke-linecap="round"/>`,
);

const BALLOON = "M22 4c9.9 0 17 8 17 18.5C39 34 30.5 44 22 44S5 34 5 22.5C5 12 12.1 4 22 4z";
const balloon = svg(
  "-5 -5 54 80",
  `<g ${DIE} stroke-width="8"><path d="${BALLOON}"/><path d="M19 44h6l-1.5 4h-3z"/><path d="M22 48c-3 5 3 8 0 13s2 6 0 8" fill="none"/></g>
   <path d="${BALLOON}" fill="#ee6c2f"/>
   <path d="M30 8.5c6 4 9 10.5 8.6 17C38 35 30.5 43.5 22 44c7.5-4 12.5-11.5 12.5-20.5 0-6-1.6-11-4.5-15z" fill="#c9541f" opacity=".55"/>
   <ellipse cx="14.5" cy="15.5" rx="3.2" ry="6" transform="rotate(28 14.5 15.5)" fill="#fff" opacity=".8"/>
   <path d="M19 44h6l-1.5 4h-3z" fill="#c9541f"/>
   <path d="M22 48c-3 5 3 8 0 13s2 6 0 8" fill="none" stroke="#9db9b2" stroke-width="1.5" stroke-linecap="round"/>`,
);

const ring = svg(
  "-5 -5 66 66",
  `<g ${DIE} stroke-width="8"><circle cx="28" cy="35" r="18"/><path d="M19 11l4.5-7h9l4.5 7-9 10z"/></g>
   <circle cx="28" cy="35" r="14.5" fill="none" stroke="#f2c04a" stroke-width="7"/>
   <path d="M42.4 38.5A14.5 14.5 0 0 1 22 48.2" fill="none" stroke="#d9a334" stroke-width="7"/>
   <path d="M15.6 29.5A13.5 13.5 0 0 1 22.5 22.4" fill="none" stroke="#fff4c7" stroke-width="2.2" stroke-linecap="round"/>
   <path d="M24.5 17.5h7l-1 4h-5z" fill="#d9a334"/>
   <path d="M19 11l4.5-7h9l4.5 7-9 10z" fill="#c7ebff"/>
   <path d="M19 11h18M23.5 4l4.5 7 4.5-7M28 11v10" fill="none" stroke="#86bfe3" stroke-width="1.1" stroke-linejoin="round"/>
   <path d="M21.5 9.5l2.6-3.6" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/>`,
);

const envelope = svg(
  "-5 -5 74 56",
  `<rect width="64" height="46" rx="5" ${DIE} stroke-width="8"/>
   <rect width="64" height="46" rx="5" fill="#fdf0e2"/>
   <path d="M0 46l24-21M64 46L40 25" stroke="#ead3bb" stroke-width="1.6"/>
   <path d="M2.5 3.5L32 26 61.5 3.5" fill="none" stroke="#dcbfa1" stroke-width="2" stroke-linejoin="round"/>
   <circle cx="32" cy="26" r="10.5" fill="#0f1714"/>
   <circle cx="32" cy="26" r="8.6" fill="none" stroke="#24352f" stroke-width="0.9"/>
   <g transform="translate(25 19) scale(0.0273)"><path d="${LOGO_PETALS}" fill="${LOGO_GREEN}"/><path d="${LOGO_STAR}" fill="${LOGO_MINT}"/></g>`,
);

const gift = svg(
  "-5 -5 62 62",
  `<g ${DIE} stroke-width="8"><rect x="6" y="24" width="40" height="28" rx="3"/><rect x="3" y="16" width="46" height="10" rx="3"/><path d="M26 16c-4-9-14-10-13-3 .6 4 7 4 13 3zM26 16c4-9 14-10 13-3-.6 4-7 4-13 3z"/></g>
   <rect x="6" y="24" width="40" height="28" rx="3" fill="#b3d6f6"/>
   <rect x="34" y="24" width="12" height="28" fill="#93c0ec"/>
   <rect x="3" y="16" width="46" height="10" rx="3" fill="#86b6e6"/>
   <rect x="22" y="16" width="8" height="36" fill="#ffe680"/>
   <rect x="22" y="16" width="8" height="10" fill="#f6d54a"/>
   <path d="M26 16c-4-9-14-10-13-3 .6 4 7 4 13 3zM26 16c4-9 14-10 13-3-.6 4-7 4-13 3z" fill="#f6d54a"/>
   <path d="M17 11.5c1.6-2 4.4-1 6.5 2.5" fill="none" stroke="#fff7cc" stroke-width="1.6" stroke-linecap="round"/>`,
);

const TICKET_MINI = "M6 0H40A5 5 0 0 0 50 0H56A6 6 0 0 1 62 6V30A6 6 0 0 1 56 36H50A5 5 0 0 0 40 36H6A6 6 0 0 1 0 30V6A6 6 0 0 1 6 0Z";
const ticketMini = svg(
  "-5 -5 72 46",
  `<path d="${TICKET_MINI}" ${DIE} stroke-width="8"/>
   <path d="${TICKET_MINI}" fill="#f3c0fa"/>
   <path d="M45 7V29" stroke="#9b4aa6" stroke-width="1.8" stroke-dasharray="3.5 3.5" stroke-linecap="round"/>
   <path d="M20 9.5l2.4 5 5.4.6-4 3.7 1.1 5.3-4.9-2.7-4.8 2.7 1.1-5.3-4-3.7 5.3-.6z" fill="#ffe680" stroke="#e0b52e" stroke-width="1" stroke-linejoin="round"/>
   <rect x="51" y="11" width="5" height="14" rx="2" fill="#d48ade"/>`,
);

const notes = svg(
  "-5 -5 54 60",
  `<g ${DIE} stroke-width="8"><path d="M14 12L40 5v8L14 20z"/><path d="M14 12h4v30h-4zM36 6h4v30h-4z"/><ellipse cx="11" cy="43" rx="7.5" ry="5.8" transform="rotate(-22 11 43)"/><ellipse cx="33" cy="37" rx="7.5" ry="5.8" transform="rotate(-22 33 37)"/></g>
   <path d="M14 12L40 5v8L14 20z" fill="#2f6bb8"/>
   <path d="M14 12h4v30h-4zM36 6h4v30h-4z" fill="#2f6bb8"/>
   <ellipse cx="11" cy="43" rx="7.5" ry="5.8" transform="rotate(-22 11 43)" fill="#2f6bb8"/>
   <ellipse cx="33" cy="37" rx="7.5" ry="5.8" transform="rotate(-22 33 37)" fill="#2f6bb8"/>
   <ellipse cx="9" cy="41.5" rx="2.2" ry="1.3" transform="rotate(-22 9 41.5)" fill="#b3d6f6"/>
   <ellipse cx="31" cy="35.5" rx="2.2" ry="1.3" transform="rotate(-22 31 35.5)" fill="#b3d6f6"/>`,
);

const confetti = {
  triangle: (color: string) => svg("0 0 10 10", `<path d="M5 .5l4.5 8.5H.5z" fill="${color}"/>`),
  squiggle: (color: string) =>
    svg("0 0 22 10", `<path d="M2 7c3-6 5 4 8-2s5 4 10-2" fill="none" stroke="${color}" stroke-width="2.6" stroke-linecap="round"/>`),
  dot: (color: string) => svg("0 0 10 10", `<circle cx="5" cy="5" r="4.5" fill="${color}"/>`),
  strip: (color: string) => svg("0 0 12 5", `<rect width="12" height="5" rx="1.5" fill="${color}"/>`),
};

/** Ordre = ordre d'empilement et d'apparition : deux bouquets qui se chevauchent, puis les confettis. */
const MINIS: { id: string; svg: string; confetti?: boolean }[] = [
  { id: "balloon", svg: balloon },
  { id: "envelope", svg: envelope },
  { id: "notes", svg: notes },
  { id: "ticket", svg: ticketMini },
  { id: "gift", svg: gift },
  { id: "ring", svg: ring },
  { id: "flute", svg: flute },
  { id: "c1", svg: confetti.triangle("#ffe680"), confetti: true },
  { id: "c2", svg: confetti.dot("#f3c0fa"), confetti: true },
  { id: "c3", svg: confetti.squiggle("#b3d6f6"), confetti: true },
  { id: "c4", svg: confetti.strip("#ee6c2f"), confetti: true },
  { id: "c5", svg: confetti.squiggle("#ffe680"), confetti: true },
  { id: "c6", svg: confetti.triangle("#f3c0fa"), confetti: true },
];

/** Mini-autocollants de l'ouverture (contenu du calque .hero__minis). */
export function renderHeroMinis(): string {
  return MINIS.map(
    (m, i) =>
      `<span class="mini mini--${m.id}${m.confetti ? " mini--confetti" : ""}" style="--i:${i}">${m.svg}</span>`,
  ).join("");
}
