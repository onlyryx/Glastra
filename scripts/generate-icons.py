"""Generate Glastra's pixel-art application icon.

Run with: python scripts/generate-icons.py
Outputs: build/icon.png (512x512), build/icon.ico (multi-size)
"""

from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
BUILD = ROOT / "build"
SIZE = 512
GRID = 16
CELL = SIZE // GRID


def mix(a: tuple[int, int, int], b: tuple[int, int, int], ratio: float) -> tuple[int, int, int]:
    return tuple(round(a[i] + (b[i] - a[i]) * ratio) for i in range(3))


def gradient_background() -> Image.Image:
    top = (233, 144, 173)
    bottom = (158, 61, 97)
    image = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    gradient = Image.new("RGBA", (SIZE, SIZE))
    pixels = gradient.load()

    for y in range(SIZE):
        for x in range(SIZE):
            diagonal = (x / SIZE) * 0.35 + (y / SIZE) * 0.65
            colour = mix(top, bottom, diagonal)
            pixels[x, y] = (*colour, 255)

    mask = Image.new("L", (SIZE, SIZE), 0)
    ImageDraw.Draw(mask).rounded_rectangle((8, 8, SIZE - 8, SIZE - 8), radius=112, fill=255)
    image.paste(gradient, (0, 0), mask)

    draw = ImageDraw.Draw(image)
    draw.rounded_rectangle(
        (20, 20, SIZE - 20, SIZE - 20),
        radius=102,
        outline=(255, 247, 250, 90),
        width=5,
    )
    return image


def draw_face(image: Image.Image) -> None:
    draw = ImageDraw.Draw(image)
    cream = (255, 247, 250, 255)
    petal = (253, 234, 240, 235)

    # 8px-grid creeper face, centred.
    face = [
        (5, 5, 7, 7),
        (10, 5, 12, 7),
        (8, 8, 9, 10),
        (6, 10, 8, 13),
        (10, 10, 12, 13),
    ]
    for x0, y0, x1, y1 in face:
        draw.rectangle(
            (x0 * CELL + CELL, y0 * CELL + CELL, x1 * CELL + CELL, y1 * CELL + CELL),
            fill=cream,
        )

    # Small blossom pixels in the top-right corner.
    for gx, gy in ((13, 2), (14, 2), (13, 3), (14, 3)):
        draw.rectangle(
            (gx * CELL, gy * CELL, gx * CELL + CELL, gy * CELL + CELL),
            fill=petal,
        )


def main() -> None:
    BUILD.mkdir(parents=True, exist_ok=True)
    image = gradient_background()
    draw_face(image)
    image.save(BUILD / "icon.png", "PNG")

    sizes = [(256, 256), (128, 128), (64, 64), (48, 48), (32, 32), (24, 24), (16, 16)]
    image.save(BUILD / "icon.ico", format="ICO", sizes=sizes)
    print(f"Wrote {BUILD / 'icon.png'} and {BUILD / 'icon.ico'}")


if __name__ == "__main__":
    main()
