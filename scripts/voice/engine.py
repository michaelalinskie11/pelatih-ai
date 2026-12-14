"""Pemuat VoxCPM2 yang hemat RAM: bobot dibaca langsung ke GPU, tidak singgah di memori utama."""

import json
import pathlib
import sys
import types

import torch
from safetensors import safe_open

MODEL = pathlib.Path.home() / "suara-model"


def load_engine():
    from transformers import LlamaTokenizerFast

    sys.modules.setdefault("torchaudio", types.ModuleType("torchaudio"))  # hanya dipakai model versi lama
    from voxcpm import VoxCPM
    from voxcpm.model import voxcpm2 as v

    cfg = v.VoxCPMConfig.model_validate_json((MODEL / "config.json").read_text())
    vae_cfg = getattr(cfg, "audio_vae_config", None)
    vae = v.AudioVAEV2(config=vae_cfg) if vae_cfg else v.AudioVAEV2()
    state = torch.load(MODEL / "audiovae.pth", map_location="cpu", weights_only=True)
    vae.load_state_dict(state.get("state_dict", state), strict=False)
    dtype = v.get_dtype(cfg.dtype)
    torch.set_default_dtype(dtype)
    with torch.device("cuda"):
        model = v.VoxCPM2Model(cfg, LlamaTokenizerFast.from_pretrained(MODEL), vae, None, device="cuda")
    torch.set_default_dtype(torch.float32)
    model = model.to("cuda")
    model.audio_vae = model.audio_vae.to("cuda", torch.float32)
    own = dict(model.named_parameters()) | dict(model.named_buffers())
    missing = set(own)
    with safe_open(MODEL / "model.safetensors", "pt", device="cuda") as f:
        for k in f.keys():
            if k in own:
                own[k].data.copy_(f.get_tensor(k))
                missing.discard(k)
    rest = [k for k in missing if not k.startswith("audio_vae") and k in dict(model.named_parameters())]
    if rest:
        raise RuntimeError(f"bobot tidak lengkap: {rest[:5]}")
    engine = VoxCPM.__new__(VoxCPM)
    engine.tts_model = model.eval().optimize(disable=True)
    engine.text_normalizer = engine.denoiser = None
    print(f"siap, GPU {torch.cuda.memory_allocated() / 1e9:.1f} GB", flush=True)
    return engine
