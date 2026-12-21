// Downloads the Whisper Base speech model files used by auto subtitles into
// tests/fixtures/models (git-ignored) so the browser tests run offline.
// Usage: node scripts/fetch-speech-model.mjs
import fs from 'node:fs';
import path from 'node:path';

const MODEL = 'onnx-community/whisper-base';
const FILES = [
  'config.json', 'generation_config.json', 'preprocessor_config.json', 'tokenizer.json', 'tokenizer_config.json',
  'special_tokens_map.json', 'added_tokens.json', 'normalizer.json', 'vocab.json', 'merges.txt',
  'onnx/encoder_model_quantized.onnx', 'onnx/decoder_model_merged_quantized.onnx',
];
const root = path.resolve('tests/fixtures/models', MODEL);
for (const f of FILES) {
  const dest = path.join(root, f);
  if (fs.existsSync(dest)) { console.log('ok  ', f); continue; }
  const res = await fetch(`https://huggingface.co/${MODEL}/resolve/main/${f}`);
  if (!res.ok) { console.log('skip', f, res.status); continue; }
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, Buffer.from(await res.arrayBuffer()));
  console.log('got ', f, (fs.statSync(dest).size / 1e6).toFixed(1), 'MB');
}
