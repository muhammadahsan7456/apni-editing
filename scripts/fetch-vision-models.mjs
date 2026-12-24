// Downloads the small on-device vision/audio models used by background removal, smart reframe and
// speaker detection into tests/fixtures/models (git-ignored) so the browser tests run offline.
// Usage: node scripts/fetch-vision-models.mjs
import fs from 'node:fs';
import path from 'node:path';

const MODELS = {
  'Xenova/modnet': ['config.json', 'preprocessor_config.json', 'onnx/model_quantized.onnx'],
};
for (const [model, files] of Object.entries(MODELS)) {
  const root = path.resolve('tests/fixtures/models', model);
  for (const f of files) {
    const dest = path.join(root, f);
    if (fs.existsSync(dest)) { console.log('ok  ', model, f); continue; }
    const res = await fetch(`https://huggingface.co/${model}/resolve/main/${f}`);
    if (!res.ok) { console.log('skip', model, f, res.status); continue; }
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, Buffer.from(await res.arrayBuffer()));
    console.log('got ', model, f, (fs.statSync(dest).size / 1e6).toFixed(1), 'MB');
  }
}
