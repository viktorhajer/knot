import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { destroyAfterDialogClose } from './destroy-after-dialog-close.ts';

test('destroys immediately when there is no animation', () => {
  let destroyed = false;
  destroyAfterDialogClose({ open: false, getAnimations: () => [] }, () => { destroyed = true; });
  assert.equal(destroyed, true);
});

test('waits for the closing animation and does not destroy a reopened dialog', async () => {
  let finish;
  let destroyed = false;
  const finished = new Promise((resolve) => { finish = resolve; });
  const dialog = { open: false, getAnimations: () => [{ finished }] };
  destroyAfterDialogClose(dialog, () => { destroyed = true; });
  assert.equal(destroyed, false);
  dialog.open = true;
  finish();
  await finished;
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(destroyed, false);
});

test('destroys after a closing animation finishes', async () => {
  let finish;
  let destroyed = false;
  const finished = new Promise((resolve) => { finish = resolve; });
  destroyAfterDialogClose({ open: false, getAnimations: () => [{ finished }] }, () => { destroyed = true; });
  finish();
  await finished;
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(destroyed, true);
});
