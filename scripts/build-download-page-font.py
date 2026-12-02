"""Create the OFL web font for the Chinese and English download pages."""

from html.parser import HTMLParser
from pathlib import Path
import string

from fontTools import subset
from fontTools.ttLib import TTFont


class PageText(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.hidden = None
        self.parts = []

    def handle_starttag(self, tag, attrs):
        if tag in ("script", "style"):
            self.hidden = tag
        self.parts.extend(value for name, value in attrs
                          if name in ("title", "alt", "aria-label") and value)

    def handle_endtag(self, tag):
        if self.hidden == tag:
            self.hidden = None

    def handle_data(self, data):
        if self.hidden is None:
            self.parts.append(data)


def build():
    root = Path(__file__).resolve().parents[1]
    site = root / "release" / "网站文件"
    original = root / "src" / "assets" / "windows-teacher" / "NotoSansSC-VF.ttf"
    text = set(string.printable + "简体中文 English")
    for name in ("download.html", "download-en.html"):
        parser = PageText()
        parser.feed((site / name).read_text(encoding="utf-8-sig"))
        text.update("".join(parser.parts))
    characters = {ord(char) for char in text if not char.isspace()} | {32}
    font = TTFont(original, recalcTimestamp=False)
    missing = characters - set(font.getBestCmap())
    if missing:
        raise ValueError("Missing glyphs: " + ", ".join(f"U+{value:04X}" for value in sorted(missing)))
    options = subset.Options()
    options.name_IDs = ["*"]
    subsetter = subset.Subsetter(options=options)
    subsetter.populate(unicodes=sorted(characters))
    subsetter.subset(font)
    font.flavor = "woff2"
    font.save(site / "assets" / "downloads-noto-sans-sc-20261202.woff2")


if __name__ == "__main__":
    build()
