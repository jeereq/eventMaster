import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  ROOM_PLAN_SEATING_RULES,
  applySeatingCheck,
  findKnownVenue,
  knownVenueText,
  parseRoomPlanSeating,
  parseRoomPlanVenue,
  resolveRoomPlanVenue,
  roomPlanSeatingText,
  seatingSeats,
} from './roomPlanVenueSeating.ts';
import { parseRoomPlanVisionDraft, roomPlanVideoSystemPrompt } from './roomPlanAiService.ts';
import {
  ROOM_PLAN_VIDEO_SURVEY_SYSTEM,
  applyVideoRoomCheck,
  emptyDraftFromSurvey,
  mergeFurnitureIntoSurvey,
  readKnownRoomSize,
  readRoomPlanVideoSurvey,
  roomPlanVideoRoomText,
  roomPlanVideoSurveyText,
} from './roomPlanVideoSurvey.ts';

const THEATRE = {
  canvas: { widthM: 44, heightM: 42 },
  ceilingM: 16,
  venue: { type: 'theatre', capacity: 2000, capacitySource: 'counted' },
  seating: [
    { name: 'Parterre', side: 'bottom', arcDeg: 50, rows: 28, seatsPerRow: 48, sections: 3, firstRowM: 4, rowDepthM: 0.95, riseM: 0.16, color: '#1E2F4D', chairStyle: 'cinema', seatMaterial: 'velvet', certainty: 0.8 },
    { name: 'Balcon', side: 'bottom', arcDeg: 70, rows: 10, seatsPerRow: 58, sections: 5, firstRowM: 21, balcony: true, certainty: 0.4, doubt: 'fond du balcon dans le noir' },
  ],
  walls: [
    { start: { x: 0, y: 0 }, end: { x: 100, y: 0 } },
    { start: { x: 100, y: 0 }, end: { x: 100, y: 100 } },
    { start: { x: 100, y: 100 }, end: { x: 0, y: 100 } },
  ],
};

describe('lieux connus', () => {
  it('reconnaît les grands lieux de RDC nommés dans la note', () => {
    assert.equal(findKnownVenue('filmé au Stade des Martyrs de la Pentecôte')?.capacity, 80_000);
    assert.equal(findKnownVenue('le stade de martyr')?.capacity, 80_000);
    assert.equal(findKnownVenue('le centre culturelle de kinshasa')?.capacity, 2_000);
    assert.equal(findKnownVenue('petit théâtre du centre culturel')?.capacity, 800);
    assert.equal(findKnownVenue('Stade TP Mazembe')?.capacity, 18_500);
    assert.equal(findKnownVenue('mariage de 120 invités'), undefined);
  });

  it('ne donne pas de capacité quand les sources se contredisent', () => {
    assert.equal(findKnownVenue('Stade Tata Raphaël'), undefined);
  });

  it('transmet la capacité à l’IA avant la lecture', () => {
    assert.match(knownVenueText('stade des martyrs'), /capacity=80000/);
    assert.equal(knownVenueText('salle de fête'), '');
  });
});

describe('lecture des gradins', () => {
  it('garde les blocs lisibles et borne les nombres', () => {
    const blocks = parseRoomPlanSeating([
      ...THEATRE.seating,
      { name: 'Sans rang', seatsPerRow: 20 },
      { rows: 900, seatsPerRow: '46', side: 'nord' },
      { name: 'Total seul', rows: 10, seats: 500 },
      null,
    ]);
    assert.equal(blocks.length, 4);
    assert.equal(blocks[0].color, '#1e2f4d');
    assert.equal(blocks[1].balcony, true);
    assert.equal(blocks[1].baseM, 4, 'un balcon sans hauteur se pose au-dessus des têtes');
    assert.deepEqual([blocks[2].rows, blocks[2].seatsPerRow, blocks[2].side], [90, 46, 'bottom']);
    assert.equal(blocks[3].seatsPerRow, 50);
  });

  it('une salle ordinaire n’est pas un grand lieu', () => {
    assert.equal(parseRoomPlanVenue({ type: 'room', capacity: 80 }), undefined);
    assert.deepEqual(resolveRoomPlanVenue({ type: 'room' }, []), { warnings: [] });
  });

  it('complète la capacité d’un lieu nommé, sans écraser celle de la personne', () => {
    const known = resolveRoomPlanVenue({ type: 'hall', capacity: 1500 }, THEATRE.seating, 'centre culturel de Kinshasa');
    assert.deepEqual([known.venue?.type, known.venue?.capacity, known.venue?.capacitySource], ['theatre', 2000, 'known']);
    const said = resolveRoomPlanVenue({ type: 'theatre', capacity: 1850, capacitySource: 'said' }, THEATRE.seating, 'centre culturel de Kinshasa');
    assert.equal(said.venue?.capacity, 1850);
  });

  it('n’applique pas la capacité du bâtiment à une petite salle comptée', () => {
    const small = resolveRoomPlanVenue({ type: 'hall' }, [{ rows: 10, seatsPerRow: 20 }], 'salle de réunion au Palais du Peuple');
    assert.equal(small.venue?.capacity, undefined);
  });

  it('prévient quand seul l’extérieur est visible', () => {
    const out = resolveRoomPlanVenue({ type: 'stadium', exteriorOnly: true }, [{ rows: 30, seatsPerRow: 900, side: 'all' }]);
    assert.ok(out.warnings.some((w) => w.includes('extérieur')));
  });
});

describe('grand lieu dans la lecture d’une photo', () => {
  it('dépasse 80 m seulement pour un grand lieu reconnu', () => {
    const stadium = parseRoomPlanVisionDraft({
      view: 'perspective', canvas: { widthM: 210, heightM: 290 }, items: [],
      venue: { type: 'stadium', field: 'footballTrack' }, seating: [{ rows: 30, seatsPerRow: 900, side: 'all' }],
    }, { widthM: 20, heightM: 16 });
    assert.deepEqual(stadium.canvas, { widthM: 210, heightM: 290 });
    assert.equal(stadium.venue?.field, 'footballTrack');
    assert.ok(!stadium.warnings.some((w) => w.includes('Aucun objet')));
    const room = parseRoomPlanVisionDraft({ canvas: { widthM: 210, heightM: 290 }, items: [] }, { widthM: 20, heightM: 16 });
    assert.equal(room.canvas.widthM, 80);
    assert.equal(room.seating, undefined);
  });

  it('ne pose pas un second balcon quand ses rangs sont comptés', () => {
    const draft = parseRoomPlanVisionDraft({ ...THEATRE, items: [{ kind: 'balcony', x: 0, y: 60, w: 100, h: 20 }, { kind: 'stage', x: 30, y: 0, w: 40, h: 20 }] }, { widthM: 20, heightM: 16 });
    assert.deepEqual(draft.items.map((i) => i.kind), ['stage']);
  });
});

describe('grand lieu dans la lecture d’une vidéo', () => {
  const parsed = () => parseRoomPlanVisionDraft({ ...THEATRE, view: 'perspective' }, { widthM: 20, heightM: 16 });
  const survey = () => readRoomPlanVideoSurvey(THEATRE, parsed());

  it('garde la hauteur et les gradins jusqu’au plan final', () => {
    const s = survey();
    assert.equal(s.room.ceilingM, 16, 'le plafond d’un théâtre n’est plus coupé à 12 m');
    assert.equal(s.seating?.length, 2);
    const { draft } = mergeFurnitureIntoSurvey(s, { ...parsed(), seating: undefined, venue: undefined, items: [{ kind: 'stage', x: 30, y: 0, w: 40, h: 20 }] });
    assert.equal(draft.seating?.length, 2);
    assert.equal(draft.venue?.type, 'theatre');
  });

  it('une salle ordinaire garde ses limites', () => {
    const raw = { ...THEATRE, venue: undefined, seating: undefined, canvas: { widthM: 200, heightM: 100 } };
    const s = readRoomPlanVideoSurvey(raw, parseRoomPlanVisionDraft(raw, { widthM: 20, heightM: 16 }));
    assert.equal(s.room.widthM, 80);
    assert.equal(s.room.ceilingM, 12);
  });

  it('dit aux lectures suivantes que les gradins sont déjà dessinés', () => {
    const text = roomPlanVideoRoomText(emptyDraftFromSurvey(survey()), []);
    assert.match(text, /g0 "Parterre".*28 rows × 48 seats/);
    assert.match(text, /Do NOT return these seats/);
    assert.equal(roomPlanSeatingText(undefined, []), '');
  });

  it('recompte les rangs à la relecture', () => {
    const draft = emptyDraftFromSurvey(survey());
    const out = applyVideoRoomCheck(draft, [], {}, () => [], [
      { id: 'g0', verdict: 'fix', rows: 24 },
      { id: 'g1', verdict: 'keep', rows: 40 },
      { verdict: 'missing', name: 'Loges', side: 'left', rows: 2, seatsPerRow: 12 },
    ]);
    assert.deepEqual(out.draft.seating?.map((b) => [b.name, b.rows]), [['Parterre', 26], ['Balcon', 10], ['Loges', 2]]);
    assert.ok(out.notes.some((note) => note.includes('26 rangs')));
  });

  it('ne retire un bloc que sur demande explicite', () => {
    const blocks = parseRoomPlanSeating(THEATRE.seating);
    assert.equal(applySeatingCheck(blocks, undefined).seating.length, 2);
    assert.equal(applySeatingCheck(blocks, [{ id: 'g9', verdict: 'remove' }]).seating.length, 2);
    assert.equal(applySeatingCheck(blocks, [{ id: 'g1', verdict: 'remove' }]).seating.length, 1);
    assert.equal(seatingSeats(blocks), 28 * 48 + 10 * 58);
  });

  it('accepte la taille d’un stade donnée par la personne', () => {
    assert.deepEqual(readKnownRoomSize({ widthM: 210, lengthM: 295, ceilingM: 30 }), { widthM: 210, lengthM: 295, ceilingM: 30 });
    assert.equal(readKnownRoomSize({ widthM: 900, lengthM: 20 }), undefined);
  });

  it('demande les gradins dans le relevé et nomme le lieu connu', () => {
    assert.match(ROOM_PLAN_VIDEO_SURVEY_SYSTEM, /"seating": \[\{/);
    assert.match(roomPlanVideoSystemPrompt(true), /tiered seating listed in the message/);
    assert.match(roomPlanVideoSurveyText({ durationS: 40, frames: 12, rawBrief: 'Stade des Martyrs' }), /KNOWN VENUE/);
  });
});

describe('amphithéâtres', () => {
  it('garde les pupitres, les bancs et la matière des marches', () => {
    const [desks, benches, odd] = parseRoomPlanSeating([
      { name: 'Amphi', rows: 16, seatsPerRow: 26, seatType: 'desk', finish: 'concrete' },
      { name: 'Cavea', rows: 34, seatsPerRow: 178, arcDeg: 300, seatType: 'bench', finish: 'stone' },
      { name: 'Autre', rows: 3, seatsPerRow: 10, seatType: 'hamac', finish: 'velours' },
    ]);
    assert.deepEqual([desks.seatType, desks.finish], ['desk', 'concrete']);
    assert.deepEqual([benches.seatType, benches.finish, benches.arcDeg], ['bench', 'stone', 240]);
    assert.deepEqual([odd.seatType, odd.finish], [undefined, undefined]);
  });

  it('reconnaît l’arène, l’orchestre et la piste de cirque', () => {
    for (const field of ['sandArena', 'orchestra', 'circusRing']) {
      assert.equal(parseRoomPlanVenue({ type: 'amphitheatre', field })?.field, field);
    }
    assert.equal(parseRoomPlanVenue({ type: 'amphitheatre', field: 'lac' })?.field, undefined);
    assert.equal(parseRoomPlanVenue({ type: 'hemicycle' })?.type, 'amphitheatre');
  });

  it('connaît Épidaure et El Jem, sans les confondre avec un autre lieu', () => {
    const epidaure = resolveRoomPlanVenue({ type: 'amphitheatre' }, [{ rows: 55, seatsPerRow: 220, seatType: 'bench' }], 'le théâtre d’Épidaure').venue;
    assert.deepEqual([epidaure?.capacity, epidaure?.field, epidaure?.openAir], [14_000, 'orchestra', true]);
    const elJem = resolveRoomPlanVenue({ type: 'amphitheatre' }, [], 'amphithéâtre d’El Djem').venue;
    assert.deepEqual([elJem?.capacity, elJem?.field], [35_000, 'sandArena']);
    assert.equal(findKnownVenue('salle El Jemaa'), undefined);
  });

  it('explique à l’IA comment lire un amphi, un hémicycle et une arène', () => {
    for (const word of ['LECTURE HALL', 'HEMICYCLE', 'ANCIENT THEATRE', 'ROMAN AMPHITHEATRE']) assert.ok(ROOM_PLAN_SEATING_RULES.includes(word), word);
  });
});
