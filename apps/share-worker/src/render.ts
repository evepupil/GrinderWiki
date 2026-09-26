import { initWasm, Resvg } from '@resvg/resvg-wasm';
import fontData from '../assets/fonts/IBMPlexMono-Regular.ttf';
import wasmModule from '@resvg/resvg-wasm/index_bg.wasm';

let rendererReady: Promise<void> | undefined;

function ensureRenderer(): Promise<void> {
  rendererReady ??= initWasm(wasmModule);
  return rendererReady;
}

export async function renderComparisonPng(svg: string): Promise<Uint8Array> {
  await ensureRenderer();
  const renderer = new Resvg(svg, {
    font: {
      fontBuffers: [new Uint8Array(fontData)],
      monospaceFamily: 'IBM Plex Mono',
      defaultFontFamily: 'IBM Plex Mono',
    },
  });
  try {
    const rendered = renderer.render();
    try {
      return rendered.asPng();
    } finally {
      rendered.free();
    }
  } finally {
    renderer.free();
  }
}
