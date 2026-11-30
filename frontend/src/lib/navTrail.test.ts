import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { backLabelForHref, nextTrail, previousFromTrail } from './navTrail.ts';

describe('navTrail', () => {
  it('suit les pages comme l’historique du navigateur', () => {
    let t: string[] = [];
    t = nextTrail(t, '/');
    t = nextTrail(t, '/marketplace/films/dune');
    t = nextTrail(t, '/marketplace/evenements/dune-mer-2-dec');
    assert.deepEqual(t, ['/', '/marketplace/films/dune', '/marketplace/evenements/dune-mer-2-dec']);
    // Retour arrière
    t = nextTrail(t, '/marketplace/films/dune');
    assert.deepEqual(t, ['/', '/marketplace/films/dune']);
    // Changement de filtre : la page est remplacée
    t = nextTrail(t, '/marketplace/evenements');
    t = nextTrail(t, '/marketplace/evenements?when=weekend');
    assert.deepEqual(t, ['/', '/marketplace/films/dune', '/marketplace/evenements?when=weekend']);
    assert.equal(nextTrail(t, '/marketplace/evenements?when=weekend'), t);
  });

  it('nomme la page précédente', () => {
    assert.equal(backLabelForHref('/'), 'Accueil');
    assert.equal(backLabelForHref('/marketplace/films/dune'), 'Le film');
    assert.equal(backLabelForHref('/marketplace/evenements/concert'), 'L’événement');
    assert.equal(backLabelForHref('/marketplace/evenements'), null);
  });

  it('retrouve la page précédente', () => {
    assert.equal(previousFromTrail(['/', '/marketplace/films/dune'], '/marketplace/evenements/x'), '/marketplace/films/dune');
    assert.equal(previousFromTrail(['/', '/marketplace/films/dune', '/marketplace/evenements/x'], '/marketplace/evenements/x'), '/marketplace/films/dune');
    assert.equal(previousFromTrail(['/marketplace/evenements/x'], '/marketplace/evenements/x'), null);
    assert.equal(previousFromTrail([], '/x'), null);
  });
});
