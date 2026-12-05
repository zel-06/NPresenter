import re
from textwrap import wrap

SECTION_WORDS = (
    "verse", "chorus", "pre-chorus", "prechorus", "bridge", "intro", "outro",
    "tag", "ending", "refrain", "interlude", "vamp", "coda",
)
BRACKET_RE = re.compile(r"^\[(.+)\]$")
PLAIN_RE = re.compile(
    r"^(" + "|".join(re.escape(w) for w in SECTION_WORDS) + r")(\s*\d+)?\s*:?$",
    re.IGNORECASE,
)


def _label_from_line(line):
    line = line.strip()
    m = BRACKET_RE.match(line)
    if m:
        return m.group(1).strip()
    if PLAIN_RE.match(line):
        return line.rstrip(":").strip()
    return None


def group_of(label):
    """Normalised section family, used by the UI for colour coding."""
    if not label:
        return "none"
    word = label.lower().split()[0].replace("-", "")
    return word if word in {w.replace("-", "") for w in SECTION_WORDS} else "other"


def format_for_slides(raw, lines_per_slide=2):
    """Re-flow plain lyrics (stanzas split by blank lines) into short slides.

    Long stanzas are cut into chunks of `lines_per_slide`. Section lines are kept.
    """
    lines_per_slide = max(1, int(lines_per_slide))
    out = []
    for block in re.split(r"\n\s*\n", (raw or "").replace("\r\n", "\n").strip()):
        lines = [ln.strip() for ln in block.split("\n") if ln.strip()]
        if lines and _label_from_line(lines[0]) is not None:
            out.append(lines.pop(0) if lines[0].startswith("[") else f"[{lines.pop(0).rstrip(':')}]")
        for i in range(0, len(lines), lines_per_slide):
            out.append("\n".join(lines[i:i + lines_per_slide]))
    # Label lines join the slide below them; everything else is split by blank lines.
    text = "\n\n".join(out)
    return re.sub(r"(\[[^\]\n]+\])\n\n", r"\1\n", text)


SCRIPTURE_SLIDE_CHARS = 260
NUMBERED_VERSE = re.compile(r"(?m)^(?=[^\S\n]*\d{1,3}[.)]?[^\S\n]+\S)")


def _split_long(block, limit=SCRIPTURE_SLIDE_CHARS):
    """Cut a long paragraph into slides at sentence ends, so the text stays big enough to read."""
    if len(block) <= limit:
        return [block]
    chunks, current = [], ""
    for sentence in re.split(r"(?<=[.!?;:])\s+", block):
        for part in wrap(sentence, limit, break_on_hyphens=False):
            if current and len(current) + 1 + len(part) > limit:
                chunks.append(current)
                current = part
            else:
                current = f"{current} {part}".strip()
    if current:
        chunks.append(current)
    return chunks


def scripture_slides(reference, text):
    """Blank lines and numbered verses mark breaks. Long verses continue on a new slide."""
    slides = []
    for block in re.split(r"\n\s*\n", (text or "").replace("\r\n", "\n").strip()):
        block = block.strip()
        if not block:
            continue
        for verse in NUMBERED_VERSE.split(block):
            for chunk in _split_long(verse.strip()):
                if chunk:
                    slides.append({"index": len(slides), "label": reference, "group": "scripture", "text": chunk})
    return slides


def text_slides(kind, title, text, points_on_one_slide=False):
    if kind == "scripture":
        return scripture_slides(title, text)

    lines = [line.strip() for line in text.splitlines() if line.strip()]
    if points_on_one_slide:
        points = ["\n".join(lines)] if lines else []
    else:
        points = [chunk for line in lines for chunk in _split_long(line)]
    return [
        {"index": index, "label": title, "group": "points", "text": point}
        for index, point in enumerate(points)
    ]


def parse_slides(lyrics):
    """Split raw lyrics into slides.

    Blank lines separate slides. A section line ([Chorus], Verse 2, Bridge:)
    labels every slide after it until the next section line.
    """
    slides = []
    label = ""
    for block in re.split(r"\n\s*\n", (lyrics or "").replace("\r\n", "\n").strip()):
        lines = [ln.rstrip() for ln in block.split("\n") if ln.strip()]
        if not lines:
            continue
        found = _label_from_line(lines[0])
        if found is not None:
            label = found
            lines = lines[1:]
            if not lines:
                continue
        slides.append({
            "index": len(slides),
            "label": label,
            "group": group_of(label),
            "text": "\n".join(lines),
        })
    return slides
