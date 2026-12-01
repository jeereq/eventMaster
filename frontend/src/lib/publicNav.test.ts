import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { isEventsPath } from './publicNav.ts';

describe('isEventsPath', () => {
  it('reconnaît l’agenda, les fiches et les films', () => {
    for (const path of ['/marketplace/evenements', '/marketplace/evenements/concert', '/marketplace/films/dune', '/evenements', '/films']) {
      assert.equal(isEventsPath(path), true, path);
    }
  });

  it('laisse le reste de la marketplace à son entrée', () => {
    for (const path of ['/', '/marketplace', '/marketplace/salles', '/marketplace/boissons/x', '/filmographie']) {
      assert.equal(isEventsPath(path), false, path);
    }
  });
});
