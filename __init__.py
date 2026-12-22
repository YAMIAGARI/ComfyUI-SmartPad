import os
import json
import math
import torch
from aiohttp import web
from server import PromptServer
from comfy.utils import common_upscale

NODE_DIR = os.path.dirname(os.path.abspath(__file__))
PRESETS_FILE = os.path.join(NODE_DIR, "presets.json")
FIXED_FIRST_KEY = "Custom (Use Override)"

DEFAULT_PRESETS = {
    FIXED_FIRST_KEY: [0, 0],
    "1:1 Square (1024x1024)": [1024, 1024],
    "16:9 Landscape (1280x720)": [1280, 720],
    "9:16 Portrait (720x1280)": [720, 1280],
    "4:3 Landscape (1152x864)": [1152, 864],
    "3:4 Portrait (864x1152)": [864, 1152],
    "3:2 Landscape (1216x832)": [1216, 832],
    "2:3 Portrait (832x1216)": [832, 1216],
    "21:9 Ultrawide (1536x640)": [1536, 640],
}

def load_presets():
    if not os.path.exists(PRESETS_FILE):
        save_presets(DEFAULT_PRESETS)
        return DEFAULT_PRESETS.copy()
    try:
        with open(PRESETS_FILE, "r", encoding="utf-8") as f:
            data = json.load(f)
            if FIXED_FIRST_KEY not in data:
                data = {FIXED_FIRST_KEY: [0, 0], **data}
            return data
    except Exception:
        return DEFAULT_PRESETS.copy()

def save_presets(presets):
    with open(PRESETS_FILE, "w", encoding="utf-8") as f:
        json.dump(presets, f, indent=2, ensure_ascii=False)

@PromptServer.instance.routes.get("/smartpad/get_presets")
async def get_presets_api(request):
    presets = load_presets()
    return web.json_response({"status": "ok", "presets": presets})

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
    return web.json_response({"status": "ok", "presets": list(presets.keys()), "preset_map": presets})

@PromptServer.instance.routes.post("/smartpad/delete_preset")
async def delete_preset(request):
    data = await request.json()
    name = data.get("name", "")
    if name == FIXED_FIRST_KEY:
        return web.json_response({"status": "error", "message": "Cannot delete default item"}, status=400)

    presets = load_presets()
    if name in presets:
        del presets[name]
        save_presets(presets)
    return web.json_response({"status": "ok", "presets": list(presets.keys()), "preset_map": presets})

@PromptServer.instance.routes.post("/smartpad/move_preset")
async def move_preset(request):
    data = await request.json()
    name = data.get("name", "")
    direction = data.get("direction", "")

    presets = load_presets()
    keys = list(presets.keys())
    if name not in keys or name == FIXED_FIRST_KEY:
        return web.json_response({"status": "ok", "presets": keys, "preset_map": presets})

    idx = keys.index(name)
    if direction == "up" and idx > 1:
        keys[idx], keys[idx - 1] = keys[idx - 1], keys[idx]
    elif direction == "down" and idx < len(keys) - 1:
        keys[idx], keys[idx + 1] = keys[idx + 1], keys[idx]

    new_presets = {k: presets[k] for k in keys}
    save_presets(new_presets)
    return web.json_response({"status": "ok", "presets": keys, "preset_map": new_presets})

@PromptServer.instance.routes.post("/smartpad/sort_presets")
async def sort_presets(request):
    data = await request.json()
    mode = data.get("mode", "wh")

    presets = load_presets()
    items = [(k, v) for k, v in presets.items() if k != FIXED_FIRST_KEY]

    if mode == "wh":
        items.sort(key=lambda x: (x[1][0], x[1][1]), reverse=True)
    elif mode == "aspect":
        items.sort(key=lambda x: ((x[1][0] / x[1][1]) if x[1][1] > 0 else 0, x[1][0]), reverse=True)
    elif mode == "name":
        items.sort(key=lambda x: x[0].lower())

    new_presets = {FIXED_FIRST_KEY: presets.get(FIXED_FIRST_KEY, [0, 0])}
    for k, v in items:
        new_presets[k] = v

    save_presets(new_presets)
    return web.json_response({"status": "ok", "presets": list(new_presets.keys()), "preset_map": new_presets})

class SmartAspectRatioPad:
    @classmethod
    def INPUT_TYPES(cls):
        presets = load_presets()
        keys = list(presets.keys())
        default_preset = "16:9 Landscape (1280x720)" if "16:9 Landscape (1280x720)" in presets else keys[0]
        return {
            "required": {
                "image": ("IMAGE",),
                "sizing_mode": (["Exact Resolution", "Aspect Ratio + Long Edge"], {"default": "Exact Resolution"}),
                "target_preset": (keys, {"default": default_preset}),
                "long_edge": ("INT", {"default": 1024, "min": 0, "max": 8192, "step": 8}),
                "override_width": ("INT", {"default": 0, "min": 0, "max": 8192, "step": 1}),
                "override_height": ("INT", {"default": 0, "min": 0, "max": 8192, "step": 1}),
                "divisible_by": ([1, 8, 16, 32, 64], {"default": 16}),
                "fit_mode": (["Fit & Pad", "Shrink Only & Pad", "Crop & Pad", "Visual Crop (Resize to Target)"], {"default": "Fit & Pad"}),
                "resize_method": (["lanczos", "bicubic", "area", "bilinear", "nearest-exact"], {"default": "lanczos"}),
                "pad_position": (["center", "top-left", "top-center", "bottom-center"], {"default": "center"}),
                "pad_color": (["black", "white", "gray", "edge_average", "custom_hex", "transparent_rgba"], {"default": "black"}),
                "custom_hex_color": ("STRING", {"default": "000000"}),
                "invert_alpha_mask": ("BOOLEAN", {"default": True, "label_on": "Invert (LoadImage Style)", "label_off": "Direct (White=Opaque)"}),
                "crop_box": ("STRING", {"default": ""}),
            },
            "optional": {
                "alpha_mask": ("MASK",),
                "ext_width": ("INT", {"forceInput": True}),
                "ext_height": ("INT", {"forceInput": True}),
            }
        }

    RETURN_TYPES = ("IMAGE", "MASK", "MASK", "INT", "INT")
    RETURN_NAMES = ("image", "pad_mask", "alpha_mask", "final_width", "final_height")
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

    def _parse_crop_box(self, crop_box_str):
        if not crop_box_str or not crop_box_str.strip():
            return None
        try:
            data = json.loads(crop_box_str)
            x = float(data.get("x", 0.0))
            y = float(data.get("y", 0.0))
            w = float(data.get("w", 1.0))
            h = float(data.get("h", 1.0))
            if w <= 0.0 or h <= 0.0:
                return None
            return (x, y, w, h)
        except Exception:
            return None

    def _parse_hex_color(self, hex_str):
        s = (hex_str or "").strip().lstrip("#")
        if len(s) == 3:
            s = "".join([c * 2 for c in s]) + "ff"
        elif len(s) == 4:
            s = "".join([c * 2 for c in s])
        elif len(s) == 6:
            s = s + "ff"
        elif len(s) != 8:
            return (0.0, 0.0, 0.0, 1.0)
        try:
            r = int(s[0:2], 16) / 255.0
            g = int(s[2:4], 16) / 255.0
            b = int(s[4:6], 16) / 255.0
            a = int(s[6:8], 16) / 255.0
            return (r, g, b, a)
        except Exception:
            return (0.0, 0.0, 0.0, 1.0)

    def process(self, image, sizing_mode, target_preset, long_edge, override_width, override_height, divisible_by, fit_mode, resize_method, pad_position, pad_color, custom_hex_color="000000", invert_alpha_mask=True, crop_box="", alpha_mask=None, ext_width=None, ext_height=None):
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

        has_external_alpha = alpha_mask is not None
        if has_external_alpha:
            m = alpha_mask.to(device=image.device, dtype=image.dtype)
            if m.dim() == 2:
                m = m.unsqueeze(0)
            if m.shape[0] != B:
                if m.shape[0] == 1:
                    m = m.expand(B, -1, -1)
                else:
                    m = m[:B]
            if m.shape[1] != orig_h or m.shape[2] != orig_w:
                m = common_upscale(m.unsqueeze(1), orig_w, orig_h, "bilinear", "disabled").squeeze(1)
            alpha_plane = (1.0 - m) if invert_alpha_mask else m
            alpha_plane = alpha_plane.clamp(0.0, 1.0).unsqueeze(1)
            img_bchw = torch.cat([img_bchw[:, :3, :, :], alpha_plane], dim=1)

        parsed_box = self._parse_crop_box(crop_box)

        if parsed_box is not None:
            nx, ny, nw, nh = parsed_box
            cx = max(0, min(orig_w - 1, int(round(nx * orig_w))))
            cy = max(0, min(orig_h - 1, int(round(ny * orig_h))))
            cw = max(1, min(orig_w - cx, int(round(nw * orig_w))))
            ch = max(1, min(orig_h - cy, int(round(nh * orig_h))))
            img_bchw = img_bchw[:, :, cy:cy + ch, cx:cx + cw]
            orig_w, orig_h = cw, ch

        if fit_mode == "Visual Crop (Resize to Target)":
            if orig_w != final_w or orig_h != final_h:
                img_bchw = common_upscale(img_bchw, final_w, final_h, resize_method, "disabled")
            new_w, new_h = final_w, final_h
        elif fit_mode == "Fit & Pad":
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

        curr_c = img_bchw.shape[1]
        r_val, g_val, b_val, a_val = self._parse_hex_color(custom_hex_color)
        need_alpha = (pad_color == "transparent_rgba") or (pad_color == "custom_hex" and a_val < 1.0) or (curr_c == 4)
        out_c = 4 if need_alpha else 3

        if curr_c == 3 and out_c == 4:
            alpha_ch = torch.ones((B, 1, new_h, new_w), dtype=image.dtype, device=image.device)
            img_bchw = torch.cat([img_bchw, alpha_ch], dim=1)
        elif curr_c == 4 and out_c == 3:
            img_bchw = img_bchw[:, :3, :, :]

        canvas = torch.zeros((B, out_c, final_h, final_w), dtype=image.dtype, device=image.device)
        if pad_color == "black":
            if out_c == 4:
                canvas[:, 3, :, :] = 1.0
        elif pad_color == "white":
            canvas[:, :3, :, :] = 1.0
            if out_c == 4:
                canvas[:, 3, :, :] = 1.0
        elif pad_color == "gray":
            canvas[:, :3, :, :] = 0.5
            if out_c == 4:
                canvas[:, 3, :, :] = 1.0
        elif pad_color == "edge_average":
            avg_color = img_bchw[:, :3, :, :].mean(dim=(2, 3), keepdim=True)
            canvas[:, :3, :, :] = avg_color.expand(B, 3, final_h, final_w)
            if out_c == 4:
                canvas[:, 3, :, :] = 1.0
        elif pad_color == "custom_hex":
            canvas[:, 0, :, :] = r_val
            canvas[:, 1, :, :] = g_val
            canvas[:, 2, :, :] = b_val
            if out_c == 4:
                canvas[:, 3, :, :] = a_val
        elif pad_color == "transparent_rgba":
            pass

        canvas[:, :, pad_top:pad_top + new_h, pad_left:pad_left + new_w] = img_bchw

        pad_mask = torch.ones((B, final_h, final_w), dtype=torch.float32, device=image.device)
        pad_mask[:, pad_top:pad_top + new_h, pad_left:pad_left + new_w] = 0.0

        if out_c == 4:
            out_alpha_mask = (1.0 - canvas[:, 3, :, :]).to(dtype=torch.float32)
        else:
            out_alpha_mask = torch.zeros((B, final_h, final_w), dtype=torch.float32, device=image.device)

        out_image = canvas.permute(0, 2, 3, 1)
        return (out_image, pad_mask, out_alpha_mask, final_w, final_h)

WEB_DIRECTORY = "./web"

NODE_CLASS_MAPPINGS = {
    "SmartAspectRatioPad": SmartAspectRatioPad
}

NODE_DISPLAY_NAME_MAPPINGS = {
    "SmartAspectRatioPad": "Smart Aspect Ratio & Pad"
}
