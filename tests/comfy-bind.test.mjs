import test from 'node:test';
import assert from 'node:assert/strict';
import { bindWorkflow } from '../src/comfy-workflow-bind.js';

test('the prompt goes to the encoder the sampler takes as positive, not the negative one', () => {
    const wf = {
        3: { class_type: 'CLIPTextEncode', inputs: { text: 'blurry, ugly', clip: ['1', 1] } },
        4: { class_type: 'CLIPTextEncode', inputs: { text: 'a portrait', clip: ['1', 1] } },
        5: { class_type: 'KSampler', inputs: { seed: 1, positive: ['4', 0], negative: ['3', 0], model: ['1', 0], latent_image: ['2', 0] } },
    };
    const out = JSON.parse(bindWorkflow(JSON.stringify(wf)).json);
    assert.equal(out[3].inputs.text, 'blurry, ugly');
    assert.equal(out[4].inputs.text, '%prompt%');
});
