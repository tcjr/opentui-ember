import assert from 'node:assert/strict';
import test from 'node:test';
import { testRender } from 'opentui-ember/test-utils';
import App from '../src/app.gts';

test('renders the starter screen', async () => {
  const setup = await testRender(App, { width: 60, height: 12 });

  try {
    await setup.renderOnce();
    assert.match(setup.captureCharFrame(), /What will you build\?/);
  } finally {
    setup.renderer.destroy();
    await setup.renderer.closed;
  }
});
