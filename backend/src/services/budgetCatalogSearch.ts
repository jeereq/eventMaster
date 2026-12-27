/**
 * Recherche du simulateur de budget : calculs purs (sans base de données).
 *
 * - comparaison de textes sans tenir compte des accents, majuscules, tirets ni apostrophes ;
 * - lecture des envies écrites librement (« un DJ, des chaises Chiavari et une tente ») pour
 *   retrouver les catégories de prestataires et de locations demandées, y compris au pluriel ;
 * - score de pertinence d’une fiche par rapport à ces envies.
 */

/** « Ngaliéma », « NGALIEMA » et « ngaliema » donnent la même clé ; tirets et apostrophes deviennent des espaces. */
export function foldText(value: unknown): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[’'`´\-_/.,;:!?()[\]{}"«»+&|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Clé sans espaces : « Ma Campagne » et « Macampagne » se rejoignent. */
function compactKey(value: unknown): string {
  return foldText(value).replace(/\s+/g, '');
}

/** Vrai si le quartier de la fiche correspond au quartier demandé (sans accents, espaces ni tirets). */
export function placeMatches(rowPlace: string | null | undefined, wanted: string | null | undefined): boolean {
  const needle = compactKey(wanted);
  if (!needle) return false;
  const hay = compactKey(rowPlace);
  if (!hay) return false;
  return hay.includes(needle) || (hay.length >= 4 && needle.includes(hay));
}

/** Pluriel simple du français : « chaises » → « chaise », « bateaux » → « bateau ». */
export function stemWord(word: string): string {
  if (word.length > 4 && word.endsWith('eaux')) return word.slice(0, -1);
  if (word.length > 4 && word.endsWith('aux')) return `${word.slice(0, -3)}al`;
  if (word.length > 4 && (word.endsWith('s') || word.endsWith('x')) && !word.endsWith('ss')) return word.slice(0, -1);
  return word;
}

const STOPWORDS = new Set([
  'avec', 'pour', 'dans', 'sans', 'une', 'des', 'les', 'aux', 'est', 'sont', 'qui', 'que', 'quoi', 'nous', 'vous',
  'notre', 'votre', 'nos', 'vos', 'mon', 'mes', 'son', 'ses', 'leur', 'leurs', 'cette', 'ces', 'tout', 'tous',
  'toute', 'toutes', 'plus', 'moins', 'tres', 'bien', 'bon', 'bonne', 'aussi', 'mais', 'donc', 'car', 'par', 'sur',
  'sous', 'entre', 'vers', 'chez', 'comme', 'faire', 'avoir', 'etre', 'veux', 'voudrais', 'souhaite', 'souhaitons',
  'aimerais', 'aimerions', 'besoin', 'faut', 'peu', 'beaucoup', 'environ', 'personne', 'personnes', 'invite',
  'invites', 'evenement', 'event', 'fete', 'soiree', 'journee', 'budget', 'prix', 'cout', 'pas', 'cher', 'chere',
  'franc', 'francs', 'congolais', 'dollar', 'dollars', 'usd', 'cdf', 'kinshasa', 'lubumbashi', 'jour', 'heure',
  'heures', 'samedi', 'dimanche', 'vendredi', 'mois', 'annee', 'the', 'and', 'convive', 'salle', 'ajouter', 'prevoir',
]);

/**
 * Mots et expressions (déjà sans accents) qui désignent chaque catégorie.
 * Un mot au pluriel est ramené au singulier avant comparaison.
 */
export const CATEGORY_SYNONYMS: Record<string, string[]> = {
  CATERING: ['traiteur', 'repas', 'buffet', 'nourriture', 'cuisine', 'cuisinier', 'plat', 'menu', 'diner', 'dejeuner', 'manger', 'restauration', 'food', 'brochette', 'grillade', 'gateau', 'patisserie', 'patissier', 'petit four', 'amuse bouche', 'cocktail dinatoire'],
  PHOTOGRAPHY: ['photo', 'photographe', 'photographie', 'shooting', 'album photo'],
  VIDEO: ['video', 'videaste', 'film', 'filmer', 'captation', 'drone', 'cameraman', 'clip'],
  DJ: ['dj', 'disc jockey', 'deejay', 'sono', 'sonorisation', 'musique', 'playlist', 'mix'],
  DECORATION: ['deco', 'decoration', 'decorateur', 'decoratrice', 'decor', 'scenographie', 'ballon'],
  SECURITY: ['securite', 'vigile', 'gardiennage', 'agent de securite', 'garde du corps', 'protocole securite'],
  FLORIST: ['fleur', 'fleuriste', 'bouquet', 'floral', 'composition florale'],
  TRANSPORT: ['transport', 'navette', 'bus', 'minibus', 'chauffeur', 'transfert'],
  MC: ['mc', 'maitre de ceremonie', 'presentateur', 'presentatrice', 'speaker', 'animateur de soiree'],
  BEAUTY_HAIR: ['coiffure', 'coiffeur', 'coiffeuse', 'maquillage', 'maquilleur', 'maquilleuse', 'makeup', 'make up', 'esthetique', 'onglerie', 'manucure'],
  EVENT_PLANNER: ['wedding planner', 'planner', 'organisateur', 'organisatrice', 'coordinateur', 'coordinatrice', 'coordination', 'agence evenementielle'],
  ENTERTAINMENT: ['animation', 'spectacle', 'danseur', 'danseuse', 'orchestre', 'live band', 'groupe musical', 'chanteur', 'chanteuse', 'artiste', 'humoriste', 'magicien', 'clown', 'fanfare', 'percussion', 'tam tam'],
  OFFICIANT: ['officiant', 'pasteur', 'pretre', 'abbe', 'celebrant', 'officier d etat civil'],
  CHILDCARE: ['nounou', 'baby sitting', 'babysitting', 'baby sitter', 'garde d enfant', 'garderie', 'coin enfant'],
  AV_TECHNICIAN: ['regie', 'regisseur', 'technicien', 'technique son', 'ingenieur son', 'mapping', 'streaming', 'diffusion en direct', 'live streaming'],
  STATIONERY: ['papeterie', 'faire part', 'carton d invitation', 'invitation imprimee', 'menu imprime', 'plan de table imprime', 'impression'],
  RENTAL_CLOTHING_MEN: ['costume', 'smoking', 'tenue homme', 'habit homme', 'location costume'],
  RENTAL_CLOTHING_WOMEN: ['robe', 'robe de mariee', 'tenue femme', 'habit femme', 'pagne'],
  RENTAL_CLOTHING_CHILD: ['tenue enfant', 'habit enfant', 'robe enfant', 'costume enfant'],
  RENTAL_CAR: ['voiture', 'limousine', 'limo', 'cortege', 'vehicule', 'berline', 'voiture de mariage', 'location voiture'],
  RENTAL_MOTO: ['moto', 'motard', 'escorte moto'],
  RENTAL_EQUIPMENT: ['groupe electrogene', 'generateur', 'climatiseur', 'ventilateur', 'brumisateur'],
  RENTAL_FURNITURE: ['mobilier', 'canape', 'lounge', 'table', 'table haute', 'mange debout', 'trone', 'fauteuil'],
  RENTAL_CHAIRS: ['chaise', 'chiavari', 'napoleon', 'tiffany', 'siege', 'housse de chaise'],
  RENTAL_AV: ['eclairage', 'lumiere', 'projecteur', 'ecran', 'ecran led', 'mur led', 'videoprojecteur', 'micro', 'enceinte', 'jeu de lumiere', 'location sono'],
  RENTAL_TABLEWARE: ['vaisselle', 'assiette', 'couvert', 'verre', 'nappe', 'linge de table', 'serviette', 'chemin de table', 'plat de service'],
  RENTAL_DECOR: ['arche', 'backdrop', 'photobooth', 'photo booth', 'tapis rouge', 'centre de table', 'chandelier', 'bougie', 'location deco'],
  RENTAL_TENT: ['tente', 'chapiteau', 'bache', 'barnum', 'tonnelle', 'pagode'],
};

type Phrase = { category: string; words: string[] };

/** Expressions les plus longues d’abord : « chemin de table » passe avant « table ». */
const PHRASES: Phrase[] = Object.entries(CATEGORY_SYNONYMS)
  .flatMap(([category, list]) => list.map((phrase) => ({ category, words: foldText(phrase).split(' ').map(stemWord) })))
  .sort((a, b) => b.words.length - a.words.length);

/** Mots du texte, sans accents et au singulier. */
export function tokenize(value: unknown): string[] {
  const folded = foldText(value);
  return folded ? folded.split(' ').map(stemWord) : [];
}

/** Clé d’orthographe : « fotographe » et « photographe », « vaiselle » et « vaisselle » se rejoignent. */
function spellingKey(word: string): string {
  return word.replace(/ph/g, 'f').replace(/(.)\1+/g, '$1');
}

/** Vrai si les deux mots sont égaux à une lettre près (ajoutée, oubliée ou remplacée). */
function withinOneEdit(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  let i = 0;
  while (i < short.length && short[i] === long[i]) i += 1;
  return short.length === long.length
    ? short.slice(i + 1) === long.slice(i + 1)
    : short.slice(i) === long.slice(i + 1);
}

/** Mots assez longs pour tolérer une faute de frappe sans confondre deux métiers. */
const SPELLING: Array<{ category: string; key: string }> = PHRASES
  .filter((phrase) => phrase.words.length === 1 && phrase.words[0].length >= 7)
  .map((phrase) => ({ category: phrase.category, key: spellingKey(phrase.words[0]) }));

function misspelledCategory(word: string): string | null {
  if (word.length < 6 || STOPWORDS.has(word)) return null;
  const key = spellingKey(word);
  return SPELLING.find((entry) => withinOneEdit(entry.key, key))?.category ?? null;
}

const NEGATIONS = new Set(['sans', 'aucun', 'aucune', 'jamais']);

/** Vrai si l’expression qui commence à `index` est précédée de « sans », « pas de », « pas d’ », « aucun »… */
function isNegated(words: string[], index: number): boolean {
  const before = words.slice(Math.max(0, index - 3), index);
  if (before.some((word) => NEGATIONS.has(word))) return true;
  const prev = words[index - 1];
  const prev2 = words[index - 2];
  return (prev === 'de' || prev === 'd') && prev2 === 'pas';
}

export type BudgetWishes = {
  /** Catégories demandées dans le texte. */
  categories: string[];
  /** Catégories écartées explicitement (« sans DJ »). */
  excluded: string[];
  /** Mots utiles restants pour chercher dans les titres et descriptions des fiches. */
  keywords: string[];
};

/** Lit les envies écrites librement par l’organisateur. */
export function parseBudgetWishes(prompt: unknown): BudgetWishes {
  const words = tokenize(prompt);
  const categories: string[] = [];
  const excluded: string[] = [];
  const used = new Set<number>();
  for (const phrase of PHRASES) {
    const size = phrase.words.length;
    for (let index = 0; index + size <= words.length; index += 1) {
      let ok = true;
      for (let k = 0; k < size; k += 1) {
        if (used.has(index + k) || words[index + k] !== phrase.words[k]) { ok = false; break; }
      }
      if (!ok) continue;
      for (let k = 0; k < size; k += 1) used.add(index + k);
      const bucket = isNegated(words, index) ? excluded : categories;
      if (!bucket.includes(phrase.category)) bucket.push(phrase.category);
    }
  }
  words.forEach((word, index) => {
    const category = used.has(index) ? null : misspelledCategory(word);
    if (!category) return;
    used.add(index);
    const bucket = isNegated(words, index) ? excluded : categories;
    if (!bucket.includes(category)) bucket.push(category);
  });
  const keywords: string[] = [];
  words.forEach((word, index) => {
    if (used.has(index) || word.length < 4 || STOPWORDS.has(word) || /^\d+$/.test(word)) return;
    if (isNegated(words, index)) return;
    if (!keywords.includes(word)) keywords.push(word);
  });
  return {
    categories: categories.filter((id) => !excluded.includes(id)),
    excluded,
    keywords: keywords.slice(0, 12),
  };
}

/** Nombre de mots-clés des envies présents dans le titre, la description ou les équipements d’une fiche. */
export function keywordHits(texts: Array<string | null | undefined>, keywords: string[]): number {
  if (!keywords.length) return 0;
  const words = new Set(texts.flatMap((text) => tokenize(text)));
  if (!words.size) return 0;
  return keywords.filter((keyword) => words.has(keyword)).length;
}

/**
 * Score de pertinence d’une fiche de prestataire ou de location.
 * Catégorie cochée > catégorie écrite dans les envies > mots-clés des envies > proximité.
 */
export function serviceRelevance(opts: {
  category: string;
  texts: Array<string | null | undefined>;
  checkedCategories: string[];
  wishes: BudgetWishes;
  place: number;
}): number {
  let score = opts.place;
  if (opts.checkedCategories.includes(opts.category)) score += 120;
  if (opts.wishes.categories.includes(opts.category)) score += 80;
  else if (opts.wishes.excluded.includes(opts.category)) score -= 200;
  score += Math.min(5, keywordHits(opts.texts, opts.wishes.keywords)) * 6;
  return score;
}

/**
 * Catégories à chercher en priorité : cochées, puis écrites dans les envies.
 * Une case cochée l’emporte sur « sans … » écrit dans le texte.
 */
export function targetCategories(checked: string[], wishes: BudgetWishes): string[] {
  const out: string[] = [];
  for (const id of checked) if (!out.includes(id)) out.push(id);
  for (const id of wishes.categories) if (!out.includes(id) && !wishes.excluded.includes(id)) out.push(id);
  return out;
}

/** Fusionne deux listes de fiches sans doublon de slug (la première l’emporte). */
export function mergeBySlug<T extends { slug: string }>(first: T[], second: T[]): T[] {
  const seen = new Set(first.map((row) => row.slug));
  const out = [...first];
  for (const row of second) {
    if (seen.has(row.slug)) continue;
    seen.add(row.slug);
    out.push(row);
  }
  return out;
}
