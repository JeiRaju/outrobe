"""Background removal with the IS-Net model, on this computer's processor.

Nothing is sent anywhere. It needs the packages in requirements.txt and the model that
install.py downloads. Without them the page cuts photos out by colour instead.
"""

import importlib.util
import io
import threading

from outrobe import config

PHOTO_SIDE = 1280  # long side of the picture handed back
MODEL_SIDE = 1024  # what the model expects
PLAIN_GROUND = (222, 218, 212, 255)
PACKAGES = ("numpy", "onnxruntime", "PIL", "pillow_heif")

_session = None
_one_at_a_time = threading.Lock()  # the model uses every core, so two at once would be slower


def available():
    """Whether everything that is needed is installed."""
    return config.MODEL.is_file() and all(importlib.util.find_spec(name) for name in PACKAGES)


def _model():
    """Loads the model the first time it is needed. That takes about a second."""
    global _session
    if _session is None:
        import onnxruntime

        onnxruntime.disable_telemetry_events()
        _session = onnxruntime.InferenceSession(
            str(config.MODEL), providers=["CPUExecutionProvider"]
        )
    return _session


def _open(content):
    """Opens a picture the right way up. HEIC, from iPhones, needs an extra package."""
    import pillow_heif
    from PIL import Image, ImageOps

    pillow_heif.register_heif_opener()
    return ImageOps.exif_transpose(Image.open(io.BytesIO(content)))


def as_jpeg(content):
    """A HEIC photo as JPEG, because most browsers can't show HEIC."""
    picture = _open(content).convert("RGB")
    picture.thumbnail((2400, 2400))
    out = io.BytesIO()
    picture.save(out, "JPEG", quality=92)
    return out.getvalue()


def check_outline(outline):
    """Raises ValueError unless it has 3 to 400 points of two numbers from 0 to 1."""
    if not 3 <= len(outline) <= 400:
        raise ValueError("outline")
    for point in outline:
        if len(point) != 2 or not all(0 <= value <= 1 for value in point):
            raise ValueError("outline")


def _box_around(outline, width, height):
    """The outlined part of the photo in pixels, with a little of its surroundings."""
    xs = [x * width for x, _ in outline]
    ys = [y * height for _, y in outline]
    room = 0.08 * max(max(xs) - min(xs), max(ys) - min(ys))
    return (
        int(max(0, min(xs) - room)),
        int(max(0, min(ys) - room)),
        int(min(width, max(xs) + room)),
        int(min(height, max(ys) + room)),
    )


def _outline_mask(outline, size, box):
    """1 inside the outline and 0 outside, with a soft edge, in the model's size."""
    import numpy as np
    from PIL import Image, ImageDraw, ImageFilter

    left, top, right, bottom = box
    points = [
        (
            (x * size[0] - left) * MODEL_SIDE / (right - left),
            (y * size[1] - top) * MODEL_SIDE / (bottom - top),
        )
        for x, y in outline
    ]
    mask = Image.new("L", (MODEL_SIDE, MODEL_SIDE))
    ImageDraw.Draw(mask).polygon(points, fill=255)
    return np.asarray(mask.filter(ImageFilter.GaussianBlur(4)), np.float32) / 255


def _predict(picture):
    """How surely each pixel belongs to the subject, from 0 to 1, in the model's size."""
    import numpy as np
    from PIL import Image

    pixels = np.asarray(
        picture.resize((MODEL_SIDE, MODEL_SIDE), Image.Resampling.LANCZOS), np.float32
    )
    pixels = pixels / max(pixels.max(), 1) - 0.5
    batch = pixels.transpose(2, 0, 1)[None]  # the model wants colour first, and a list of photos
    with _one_at_a_time:
        model = _model()
        return model.run(None, {model.get_inputs()[0].name: batch})[0][0, 0]


def _main_shapes(mask):
    """Keeps the biggest shape in a small mask, and others nearly as big, like a second shoe."""
    import numpy as np

    height, width = mask.shape
    labels = np.zeros(mask.shape, int)
    sizes = [0]  # label 0 is the background
    for start in zip(*np.nonzero(mask), strict=True):
        if labels[start]:
            continue
        label = len(sizes)
        labels[start] = label
        stack = [start]
        size = 0
        while stack:
            y, x = stack.pop()
            size += 1
            for near in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
                inside = 0 <= near[0] < height and 0 <= near[1] < width
                if inside and mask[near] and not labels[near]:
                    labels[near] = label
                    stack.append(near)
        sizes.append(size)
    keep = [label for label, size in enumerate(sizes) if label and size >= 0.12 * max(sizes)]
    return np.isin(labels, keep)


def _clean_up(certainty):
    """Sharpens the model's answer and drops stray bits, such as a coat hanger."""
    import numpy as np
    from PIL import Image, ImageFilter

    certainty = np.clip((certainty / certainty.max() - 0.2) / 0.6, 0, 1)
    full = Image.fromarray((certainty * 255).astype("uint8"))
    small = np.asarray(full.resize((160, 160), Image.Resampling.BOX)) > 60
    shapes = Image.fromarray((_main_shapes(small) * 255).astype("uint8"))
    shapes = shapes.filter(ImageFilter.MaxFilter(3))  # a margin, so no soft edge is lost
    shapes = shapes.resize(full.size, Image.Resampling.BILINEAR)
    return certainty * (np.asarray(shapes) > 20)


def remove_background(content, outline=None):
    """Turns a photo into a PNG with a clear background, or None if nothing stands out.

    ``outline`` is drawn around the piece by the owner, as (x, y) points from 0 to 1. Only
    what is inside it can be kept, and the model looks at just that part of the photo.
    """
    from PIL import Image

    photo = _open(content)
    if photo.has_transparency_data:  # a cut-out already: give the model a background to remove
        photo = photo.convert("RGBA")
        photo = Image.alpha_composite(Image.new("RGBA", photo.size, PLAIN_GROUND), photo)
    photo = photo.convert("RGB")
    photo.thumbnail((PHOTO_SIDE, PHOTO_SIDE), Image.Resampling.LANCZOS)

    box = (0, 0, *photo.size)
    if outline:
        box = _box_around(outline, *photo.size)
        if box[2] - box[0] < 16 or box[3] - box[1] < 16:
            return None
    certainty = _predict(photo.crop(box))
    if outline:
        inside = _outline_mask(outline, photo.size, box)
        certainty = certainty * inside

    # Too unsure, or the "subject" is next to nothing or the whole picture: better to say so.
    if certainty.max() < (0.25 if outline else 0.5):
        return None
    certainty = _clean_up(certainty)
    kept = (certainty > 0.5).sum()
    share = kept / inside.sum() if outline else kept / certainty.size
    low, high = (0.12, 1.1) if outline else (0.01, 0.98)
    if not low < share < high:
        return None

    alpha = Image.new("L", photo.size)
    part = Image.fromarray((certainty * 255).astype("uint8"))
    size = (box[2] - box[0], box[3] - box[1])
    alpha.paste(part.resize(size, Image.Resampling.LANCZOS), box[:2])
    photo.putalpha(alpha)
    out = io.BytesIO()
    photo.save(out, "PNG", compress_level=3)
    return out.getvalue()
