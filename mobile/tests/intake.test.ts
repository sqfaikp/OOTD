import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canAddMain, confirmedItem, duplicateNote, newDraft, runQueue } from '../src/intake.ts';

test('each selection is independent and needs a category before saving', () => {
  const first = newDraft('a');
  const second = newDraft('a');
  assert.notEqual(first.id, second.id);
  assert.throws(() => confirmedItem(first), /类别/);
  assert.match(duplicateNote(first, [first, second], [])!, /照片/);
  const top = confirmedItem({ ...first, category: 'top' });
  assert.equal(top.name, '我的上衣');
  const other = { ...second, uri: 'b', category: 'top' as const, name: ' 白 T ' };
  assert.match(duplicateNote(other, [], [{ ...top, name: '白t' }])!, /同名/);
  assert.equal(
    duplicateNote({ ...other, category: 'bottom' }, [], [{ ...top, name: '白t' }]),
    undefined,
  );
});
test('only an uploaded main absent from inventory can be added', () => {
  const item = confirmedItem({ ...newDraft('a'), category: 'bottom' });
  assert.ok(canAddMain(item, []));
  assert.ok(!canAddMain(item, [item]));
  assert.ok(!canAddMain({ ...item, fromWardrobe: true }, []));
  assert.ok(!canAddMain({ ...item, id: 'knit' }, []));
  assert.ok(!canAddMain({ ...item, uri: undefined }, []));
});
test('a bad photo stays editable while acknowledged saves leave the queue', async () => {
  const rows = ['a', 'b', 'c'].map(newDraft);
  const attempted: string[] = [];
  const pending = new Set(rows);
  const save = async () => {
    await runQueue(
      [...pending],
      () => true,
      async (row) => {
        attempted.push(row.uri);
        if (row.uri === 'b' && attempted.length === 2) throw Error('bad photo');
      },
      (row) => pending.delete(row),
      () => true,
    );
  };
  await save();
  assert.deepEqual([...pending], [rows[1]]);
  await save();
  assert.deepEqual(attempted, ['a', 'b', 'c', 'b']);
  assert.equal(pending.size, 0);
});
test('stopping keeps the current response, switching accounts drops it', async () => {
  for (const switched of [true, false]) {
    let active = true,
      stop = false,
      calls = 0;
    const results: string[] = [];
    await runQueue(
      ['a', 'b'].map(newDraft),
      () => active,
      async (row) => {
        calls++;
        stop = true;
        active = !switched;
        return row.uri;
      },
      (_, value) => results.push(value),
      () => false,
      () => stop,
    );
    assert.equal(calls, 1);
    assert.deepEqual(results, switched ? [] : ['a']);
  }
});
test('service interruption stops without retries', async () => {
  let calls = 0;
  await runQueue(
    ['a', 'b'].map(newDraft),
    () => true,
    async () => {
      calls++;
      throw Error('timeout');
    },
    () => assert.fail(),
    () => false,
  );
  assert.equal(calls, 1);
});
