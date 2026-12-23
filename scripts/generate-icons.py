"""Generate crisp flat ICTC Archive brand icons (.png and multi-res .ico)."""

from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent


def render_ictc_logo(size: int = 1024) -> Image.Image:
    s = size / 256.0
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)

    # Outer flat Cobalt Blue tile
    d.rounded_rectangle(
        [16 * s, 16 * s, 240 * s, 240 * s],
        radius=44 * s,
        fill="#2563EB",
    )

    # Top folder tab (soft ice-blue tint)
    d.rounded_rectangle(
        [56 * s, 60 * s, 132 * s, 108 * s],
        radius=14 * s,
        fill="#DBEAFE",
    )
    d.rounded_rectangle(
        [56 * s, 76 * s, 200 * s, 114 * s],
        radius=14 * s,
        fill="#DBEAFE",
    )

    # Main flat white archive body
    d.rounded_rectangle(
        [56 * s, 96 * s, 200 * s, 196 * s],
        radius=14 * s,
        fill="#FFFFFF",
    )

    # Vertical Cobalt Blue zipper track
    d.rectangle([118 * s, 96 * s, 138 * s, 158 * s], fill="#2563EB")

    # Alternating flat white zipper teeth
    teeth = [
        (122, 104),
        (128, 113),
        (122, 122),
        (128, 131),
        (122, 140),
    ]
    for x, y in teeth:
        d.rounded_rectangle(
            [x * s, y * s, (x + 6) * s, (y + 5) * s],
            radius=1.5 * s,
            fill="#FFFFFF",
        )

    # Archive Amber zipper pull latch
    d.rounded_rectangle(
        [114 * s, 154 * s, 142 * s, 180 * s],
        radius=7 * s,
        fill="#F59E0B",
    )
    d.rounded_rectangle(
        [123 * s, 163 * s, 133 * s, 171 * s],
        radius=3 * s,
        fill="#FFFFFF",
    )

    return img


def main() -> None:
    master = render_ictc_logo(1024)

    outputs = [
        (ROOT / "desktop/public/icon.png", 256),
        (ROOT / ".github/assets/logo.png", 256),
        (ROOT / "desktop/src-tauri/icons/128x128.png", 128),
        (ROOT / "desktop/src-tauri/icons/32x32.png", 32),
    ]
    for path, dim in outputs:
        path.parent.mkdir(parents=True, exist_ok=True)
        master.resize((dim, dim), Image.Resampling.LANCZOS).save(path, format="PNG")
        print(f"Wrote {path} ({dim}x{dim})")

    ico_path = ROOT / "desktop/src-tauri/icons/icon.ico"
    master.save(
        ico_path,
        format="ICO",
        sizes=[(16, 16), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)],
    )
    print(f"Wrote {ico_path} (multi-size ICO)")


if __name__ == "__main__":
    main()
