import assert from 'node:assert/strict';
import test from 'node:test';
import { reserveClientCode } from '../src/sheetsLLeads.js';

// In-memory stand-in for the Prisma calls reserveClientCode makes.
function fakePrisma(clients = []) {
  const items = clients.map(c => ({ collection: 'clients', id: c.code, code: c.code, data: { ...c } }));
  const tx = {
    $executeRaw: async () => 0,
    collectionItem: {
      findMany: async ({ where }) => items.filter(i => i.collection === where.collection),
      findFirst: async ({ where }) => items.find(i => where.OR.some(o => (o.id && i.id === o.id) || (o.code && i.code === o.code))) || null,
      create: async ({ data }) => { const item = { ...data }; items.push(item); return item; },
      update: async ({ where, data }) => { const item = items.find(i => i.id === where.id); item.data = data.data; return item; },
    },
    sequenceCounter: { upsert: async () => ({}) },
  };
  return { items, $transaction: async fn => fn(tx) };
}

test('an existing client keeps its code (found by phone in any format)', async () => {
  const prisma = fakePrisma([{ code: 'L7001', telephone: '0663555703' }]);
  const out = await reserveClientCode(prisma, { telephone: '212663555703', nom: 'Si Mohammed' });
  assert.deepEqual(out, { status: 'ok', created: false, client: { code: 'L7001' } });
  assert.equal(prisma.items.length, 1);
});

test('an unknown phone gets the next L code, never an A code', async () => {
  const prisma = fakePrisma([{ code: 'L7001', telephone: '212600000001' }, { code: 'A850', telephone: '212600000002' }]);
  const out = await reserveClientCode(prisma, { telephone: '212611111111', nom: 'Hassan', source: 'funnel agricol' });
  assert.equal(out.created, true);
  assert.equal(out.client.code, 'L7002');
  const created = prisma.items.at(-1);
  assert.equal(created.data.telephone, '212611111111');
  assert.equal(created.data.codeClientUltex, 'L7002');
  assert.equal(created.data.sourcePremierContact, 'funnel agricol');
});

test('an invalid phone (WhatsApp username) is refused', async () => {
  await assert.rejects(reserveClientCode(fakePrisma(), { telephone: 'MA.1870050567481023' }), /Téléphone invalide/);
});
