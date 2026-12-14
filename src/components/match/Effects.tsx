"use client";

import { Bloom, EffectComposer, N8AO, SMAA, ToneMapping, Vignette } from "@react-three/postprocessing";
import { ToneMappingMode } from "postprocessing";
import type { Quality } from "@/lib/device";

/** Sentuhan akhir siaran TV: pendar lampu, bayangan kontak, dan pewarnaan film. */
export default function Effects({ quality }: { quality: Quality }) {
  if (quality < 2) {
    return (
      <EffectComposer multisampling={quality === 0 ? 4 : 0}>
        <Bloom mipmapBlur intensity={0.5} luminanceThreshold={1} luminanceSmoothing={0.2} levels={5} resolutionScale={0.5} />
        <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
        {quality === 1 ? <SMAA /> : <></>}
      </EffectComposer>
    );
  }
  return (
    <EffectComposer multisampling={0}>
      <N8AO halfRes aoRadius={0.7} distanceFalloff={0.6} intensity={2.2} quality="performance" />
      <Bloom mipmapBlur intensity={0.55} luminanceThreshold={1} luminanceSmoothing={0.2} levels={7} />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      <SMAA />
      <Vignette offset={0.25} darkness={0.55} />
    </EffectComposer>
  );
}
