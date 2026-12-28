import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULT_ROOM_PLAN_MODEL, ROOM_PLAN_MODELS, missingModelKey, roomPlanModel } from './roomPlanModels.ts';

describe('modèles de lecture des salles', () => {
  it('la page d’administration propose exactement les modèles que le serveur accepte', () => {
    const source = readFileSync(new URL('../../../backend/src/services/aiStudioModels.ts', import.meta.url), 'utf8');
    const block = source.slice(source.indexOf('AVAILABLE_ROOM_PLAN_MODELS'), source.indexOf('AVAILABLE_PRICE_RESEARCH_MODELS'));
    const server = [...block.matchAll(/id: '([^']+)'.*provider: '([^']+)'/g)].map(([, id, provider]) => `${provider} ${id}`);
    assert.ok(server.length > 5);
    assert.deepEqual(ROOM_PLAN_MODELS.map((model) => `${model.provider} ${model.id}`).sort(), server.sort());
  });

  it('un modèle inconnu ou absent revient à celui par défaut', () => {
    assert.equal(roomPlanModel(undefined).id, DEFAULT_ROOM_PLAN_MODEL);
    assert.equal(roomPlanModel('inconnu').id, DEFAULT_ROOM_PLAN_MODEL);
    assert.equal(roomPlanModel('gpt-6.1-terra').badge, 'OpenAI');
  });

  it('dit quelle clé manque et qui répond à la place', () => {
    assert.equal(missingModelKey('claude-opus-5-6', { anthropic: true }), null);
    assert.equal(missingModelKey('claude-opus-5-6', undefined), null);
    assert.match(missingModelKey('claude-opus-5-6', { anthropic: false, openai: true, google: false })!, /ANTHROPIC_API_KEY.*OpenAI répond/);
    assert.match(missingModelKey('gpt-6-astra', { anthropic: true, openai: false, google: false })!, /OPENAI_API_KEY.*ne fonctionnera pas/);
    assert.match(missingModelKey('gemini-3-flash', { anthropic: true, openai: false, google: false })!, /GEMINI_API_KEY.*Anthropic Claude répond/);
  });
});
