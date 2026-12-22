import os
import json
import math
import torch
from aiohttp import web
from server import PromptServer
from comfy.utils import common_upscale

NODE_DIR = os.path.dirname(os.path.abspath(__file__))
PRESETS_FILE = os.path.join(NODE_DIR, "presets.json")

DEFAULT_PRESETS = {
    "Custom (Use Override)":,
    "1:1 Square (1024x1024)":,
    "16:9 Landscape (1280x720)":,
    "9:16 Portrait (720x1280)":,
    "4:3 Landscape (1152x864)":,
    "3:4 Portrait (864x1152)":,
    "3:2 Landscape (1216x832)":,
    "2:3 Portrait (832x1216)":,
    "21:9 Ultrawide (1536x640)":,
}

def load_presets():
    if not os.path.exists(PRESETS_FILE):
        save_presets(DEFAULT_PRESETS)
        return DEFAULT_PRESETS.copy()
    try:
        with open(PRESETS_FILE, "r", encoding="utf-8") as f:
            data = json.load(f)
            if "Custom (Use Override)" not in data:
                data = {"Custom (Use Override)":, **data}
            return data
    except Exception:
        return DEFAULT_PRESETS.copy()

def save_presets(presets):
    with open(PRESETS_FILE, "w", encoding="utf-8") as f:
        json.dump(presets, f, indent=2, ensure_ascii=False)

@PromptServer.instance.routes.post("/smartpad/add_preset")
async def add_preset(request):
    data = await request.json()
    name = data.get("name", "").strip()
    width = int(data.get("width", 0))
    height = int(data.get("height", 0))
    if not name or width <= 0 or height <= 0:
        return web.json_response({"status": "error", "message": "Invalid input"}, status=400)
    
    presets = load_presets()
    presets[name] = [width, height]
    save_presets(presets)
    return web.json_response({"status": "ok", "presets": list(presets.keys())})

@PromptServer.instance.routes.post("/smartpad/delete_preset")
async def delete_preset(request):
    data = await request.json()
    name = data.get("name", "")
    if name == "Custom (Use Override)":
        return web.json_response({"status": "error", "message": "Cannot delete default item"}, status=400)
    
    presets = load_presets()
    if name in presets:
        del presets[name]
        save_presets(presets)
    return web.json_response({"status": "ok", "presets": list(presets.keys())})

class SmartAspectRatioPad:
    @classmethod
    def INPUT_TYPES(cls):
        presets = load_presets()
        return {
            "required": {
                "image": ("IMAGE",),
                "sizing_mode": (["Exact Resolution", "Aspect Ratio + Long Edge"], {"default": "Exact Resolution"}),
                "target_preset": (list(presets.keys()), {"default": "16:9 Landscape (1280x720)" if "16:9 Landscape (1280x720)" in presets else list(presets.keys())[0]}),
                "long_edge": ("INT", {"default": 1024, "min": 0, "max": 8192, "step": 8}),
                "override_width": ("INT", {"default": 0, "min": 0, "max": 8192, "step": 1}),
                "override_height": ("INT", {"default": 0, "min": 0, "max": 8192, "step": 1}),
                "divisible_by": ([1, 8, 16, 32, 64], {"default": 16}),
                "fit_mode": (["Fit & Pad", "Shrink Only & Pad", "Crop & Pad"], {"default": "Fit & Pad"}),
                "resize_method": (["lanczos", "bicubic", "area", "bilinear", "nearest-exact"], {"default": "lanczos"}),
                "pad_position": (["center", "top-left", "top-center", "bottom-center"], {"default": "center"}),
                "pad_color": (["black", "white", "gray", "edge_average"], {"default": "black"}),
            },
            "optional": {
                "ext_width": ("INT", {"forceInput": True}),
                "ext_height": ("INT", {"forceInput": True}),
            }
        }

    RETURN_TYPES = ("IMAGE", "MASK", "INT", "INT")
    RETURN_NAMES = ("image", "pad_mask", "final_width", "final_height")
    FUNCTION = "process"
    CATEGORY = "image/transform"

    def _round_up(self, val, multiple):
        if multiple <= 1:
            return int(round(val))
        return int(math.ceil(val / multiple) * multiple)

    def _calc_offset(self, diff, position, axis):
        if position == "center":
            return diff // 2
        elif position == "top-left":
            return 0
        elif position == "top-center":
            return (diff // 2) if axis == "x" else 0
        elif position == "bottom-center":
            return (diff // 2) if axis == "x" else diff
        return diff // 2

    def process(self, image, sizing_mode, target_preset, long_edge, override_width, override_height, divisible_by, fit_mode, resize_method, pad_position, pad_color, ext_width=None, ext_height=None):
        B, orig_h, orig_w, C = image.shape
        presets = load_presets()
        preset_w, preset_h = presets.get(target_preset, [0, 0])
        
        ref_w = preset_w
        ref_h = preset_h

        if override_width > 0:
            ref_w = override_width
        if override_height > 0:
            ref_h = override_height

        if ext_width is not None and ext_width > 0:
            ref_w = ext_width
        if ext_height is not None and ext_height > 0:
            ref_h = ext_height

        if ref_w <= 0:
            ref_w = orig_w
        if ref_h <= 0:
            ref_h = orig_h

        if sizing_mode == "Aspect Ratio + Long Edge":
            aspect = ref_w / ref_h
            target_long = long_edge if long_edge > 0 else max(orig_w, orig_h)
            if aspect >= 1.0:
                target_w = target_long
                target_h = target_long / aspect
            else:
                target_h = target_long
                target_w = target_long * aspect
        else:
            target_w = ref_w
            target_h = ref_h

        final_w = self._round_up(target_w, divisible_by)
        final_h = self._round_up(target_h, divisible_by)

        img_bchw = image.permute(0, 3, 1, 2)

        if fit_mode == "Fit & Pad":
            scale = min(final_w / orig_w, final_h / orig_h)
            new_w = max(1, int(round(orig_w * scale)))
            new_h = max(1, int(round(orig_h * scale)))
            if new_w != orig_w or new_h != orig_h:
                img_bchw = common_upscale(img_bchw, new_w, new_h, resize_method, "disabled")
        elif fit_mode == "Shrink Only & Pad":
            if orig_w > final_w or orig_h > final_h:
                scale = min(final_w / orig_w, final_h / orig_h)
                new_w = max(1, int(round(orig_w * scale)))
                new_h = max(1, int(round(orig_h * scale)))
                img_bchw = common_upscale(img_bchw, new_w, new_h, resize_method, "disabled")
            else:
                new_w, new_h = orig_w, orig_h
        elif fit_mode == "Crop & Pad":
            crop_w = min(orig_w, final_w)
            crop_h = min(orig_h, final_h)
            crop_x = self._calc_offset(orig_w - crop_w, pad_position, "x")
            crop_y = self._calc_offset(orig_h - crop_h, pad_position, "y")
            img_bchw = img_bchw[:, :, crop_y:crop_y + crop_h, crop_x:crop_x + crop_w]
            new_w, new_h = crop_w, crop_h

        pad_w = max(0, final_w - new_w)
        pad_h = max(0, final_h - new_h)
        pad_left = self._calc_offset(pad_w, pad_position, "x")
        pad_top = self._calc_offset(pad_h, pad_position, "y")

        if pad_color == "black":
            canvas = torch.zeros((B, C, final_h, final_w), dtype=image.dtype, device=image.device)
        elif pad_color == "white":
            canvas = torch.ones((B, C, final_h, final_w), dtype=image.dtype, device=image.device)
        elif pad_color == "gray":
            canvas = torch.full((B, C, final_h, final_w), 0.5, dtype=image.dtype, device=image.device)
        elif pad_color == "edge_average":
            avg_color = img_bchw.mean(dim=(2, 3), keepdim=True)
            canvas = avg_color.expand(B, C, final_h, final_w).clone()

        canvas[:, :, pad_top:pad_top + new_h, pad_left:pad_left + new_w] = img_bchw

        mask = torch.ones((B, final_h, final_w), dtype=torch.float32, device=image.device)
        mask[:, pad_top:pad_top + new_h, pad_left:pad_left + new_w] = 0.0

        out_image = canvas.permute(0, 2, 3, 1)
        return (out_image, mask, final_w, final_h)

WEB_DIRECTORY = "./web"

NODE_CLASS_MAPPINGS = {
    "SmartAspectRatioPad": SmartAspectRatioPad
}

NODE_DISPLAY_NAME_MAPPINGS = {
    "SmartAspectRatioPad": "Smart Aspect Ratio & Pad"
}
