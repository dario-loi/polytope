"""matplotlib integration: style files, colormaps and direct line labels.

The module is named ``mpl`` so that it does not shadow ``matplotlib`` itself.
Importing it registers the colormaps ``ply-sequential`` and ``ply-diverging``
(plus their ``_r`` reversals) when matplotlib is installed. ``style_path()``
works without matplotlib.
"""

from __future__ import annotations

import math
import re
from pathlib import Path
from typing import TYPE_CHECKING, Any, Iterable, Sequence

from ._tokens import CATEGORICAL, COLORS, DIVERGING, SEQUENTIAL

try:
    import matplotlib as _matplotlib
    from matplotlib.colors import LinearSegmentedColormap
except ImportError:  # matplotlib is an optional extra
    _matplotlib = None
    LinearSegmentedColormap = None

if TYPE_CHECKING:
    from matplotlib.axes import Axes
    from matplotlib.figure import Figure
    from matplotlib.text import Annotation

__all__ = [
    "DIVERGING_NAME",
    "SEQUENTIAL_NAME",
    "diverging_cmap",
    "inline_svg",
    "label_lines",
    "rc_params",
    "register_cmaps",
    "save_inline_svg",
    "sequential_cmap",
    "style_path",
    "use",
]

SEQUENTIAL_NAME = "ply-sequential"
DIVERGING_NAME = "ply-diverging"

_STYLE_DIR = Path(__file__).resolve().parent / "styles"
_MODES = ("light", "dark")
_HEX_VALUE = re.compile(r"^#[0-9A-Fa-f]{6}([0-9A-Fa-f]{2})?(\s|$)")


def _require() -> None:
    if _matplotlib is None:
        raise ImportError(
            "This function needs matplotlib. Install it with "
            "pip install \"polytope-theme[matplotlib]\"."
        )


def style_path(mode: str = "light") -> Path:
    """Return the path of the generated .mplstyle file for ``mode``.

    Prefer ``use(mode)`` or ``rc_params(mode)``: they read "#RRGGBB" colors
    that ``plt.style.use(path)`` skips when the file writes them unquoted.
    """
    if mode not in _MODES:
        raise ValueError(f"mode must be one of {_MODES!r}, got {mode!r}")
    return _STYLE_DIR / f"polytope-{mode}.mplstyle"


def sequential_cmap(name: str = SEQUENTIAL_NAME, n: int = 256) -> "LinearSegmentedColormap":
    """Cobalt ramp from light to dark, built from the SEQUENTIAL tokens."""
    _require()
    return LinearSegmentedColormap.from_list(name, SEQUENTIAL, N=n)


def diverging_cmap(name: str = DIVERGING_NAME, n: int = 256) -> "LinearSegmentedColormap":
    """Cobalt -> gray midpoint -> tomato, built from the DIVERGING tokens.

    Center the data on the midpoint, for example with
    ``matplotlib.colors.TwoSlopeNorm(vcenter=0)`` or symmetric vmin/vmax.
    """
    _require()
    return LinearSegmentedColormap.from_list(name, DIVERGING, N=n)


def register_cmaps(force: bool = False) -> None:
    """Register ply-sequential, ply-diverging and their _r reversals.

    Names already present are left alone unless ``force`` is true.
    """
    _require()
    for cmap in (sequential_cmap(), diverging_cmap()):
        for item in (cmap, cmap.reversed()):
            if force or item.name not in _matplotlib.colormaps:
                _matplotlib.colormaps.register(item, name=item.name, force=force)


def rc_params(mode: str = "light") -> dict[str, str]:
    """Return the style for ``mode`` as a dict of rcParams values (strings).

    The generated .mplstyle file stores colors as bare hex (``FFFFFF``) because
    matplotlib's rc parser treats an unquoted "#" as a comment. This returns them
    as ``#RRGGBB``. The dict works with ``matplotlib.style.use`` and
    ``matplotlib.rc_context``.
    """
    params: dict[str, str] = {}
    for raw in style_path(mode).read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or ":" not in line:
            continue
        key, value = (part.strip() for part in line.split(":", 1))
        if _HEX_VALUE.match(value):
            value = value.split()[0]
        else:
            value = value.split(" #", 1)[0].strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in "\"'":
            value = value[1:-1]
        if re.fullmatch(r"[0-9A-Fa-f]{6}", value):
            value = "#" + value
        params[key] = value
    return params


def use(mode: str = "light") -> None:
    """Apply the style for ``mode`` and make ply-sequential the default image cmap."""
    _require()
    import matplotlib.style

    matplotlib.style.use(rc_params(mode))
    register_cmaps()
    _matplotlib.rcParams["image.cmap"] = SEQUENTIAL_NAME


def _line_end(line: Any) -> tuple[float, float] | None:
    """Return the finite data point with the largest x, or None."""
    xs = line.get_xdata(orig=False)
    ys = line.get_ydata(orig=False)
    best = None
    for x, y in zip(xs, ys):
        try:
            fx, fy = float(x), float(y)
        except (TypeError, ValueError):
            continue
        if not (math.isfinite(fx) and math.isfinite(fy)):
            continue
        if best is None or fx >= best[0]:
            best = (fx, fy)
    return best


def _spread(positions: Sequence[float], gap: float) -> list[float]:
    """Move 1-D positions apart so neighbours are at least ``gap`` apart.

    Colliding labels are grouped and each group is centred on the mean of its
    members, so a label only moves when it overlaps another one.
    """
    order = sorted(range(len(positions)), key=lambda i: positions[i])
    groups: list[tuple[list[int], float]] = []  # (members, first position)
    for idx in order:
        groups.append(([idx], positions[idx]))
        while len(groups) > 1:
            (prev, prev_start), (cur, cur_start) = groups[-2], groups[-1]
            if cur_start - (prev_start + gap * (len(prev) - 1)) >= gap:
                break
            members = prev + cur
            mean = sum(positions[i] for i in members) / len(members)
            groups[-2:] = [(members, mean - gap * (len(members) - 1) / 2)]
    out = [0.0] * len(positions)
    for members, first in groups:
        for k, idx in enumerate(members):
            out[idx] = first + k * gap
    return out


def label_lines(
    ax: "Axes",
    labels: Iterable[str] | None = None,
    *,
    offset: float = 6.0,
    color: str | None = None,
    fontsize: float | str | None = None,
    min_gap: float | None = None,
    leader: bool = True,
    remove_legend: bool = False,
) -> list["Annotation"]:
    """Direct-label each line at its right end, in the text color.

    Labels use ``rcParams["text.color"]`` (or ``color``) and never the series
    color, so the line itself carries the hue and the label stays readable.
    Call it after plotting and after setting axis limits. Overlapping labels
    are spread vertically, and a label moved away from its line gets a thin
    leader line back to the line end.

    Parameters
    ----------
    ax:
        Axes holding the lines.
    labels:
        Optional labels in line order. Defaults to each line's own label;
        lines whose label starts with "_" are skipped.
    offset:
        Horizontal distance from the line end, in points.
    color:
        Label color. Defaults to the style's text color.
    fontsize:
        Label size. Defaults to ``rcParams["legend.fontsize"]``.
    min_gap:
        Minimum vertical distance between labels, in points. Defaults to
        1.2 times the font size.
    leader:
        Draw a leader line for labels moved more than a third of the font size.
    remove_legend:
        Remove an existing legend. Off by default: with two or more series a
        legend stays as the primary key and the labels supplement it.
    """
    _require()
    from matplotlib.font_manager import FontProperties

    rc = _matplotlib.rcParams
    color = color or rc["text.color"]
    fontsize = fontsize if fontsize is not None else rc["legend.fontsize"]
    size_pt = FontProperties(size=fontsize).get_size_in_points()
    gap_pt = min_gap if min_gap is not None else 1.2 * size_pt

    lines = ax.get_lines()
    if labels is None:
        items = [(ln, ln.get_label()) for ln in lines if not str(ln.get_label()).startswith("_")]
    else:
        items = list(zip(lines, labels))

    ends = []
    for line, text in items:
        end = _line_end(line)
        if end is not None:
            ends.append((line, str(text), end))
    if not ends:
        return []

    fig = ax.figure
    points_per_px = 72.0 / fig.dpi
    to_px = ax.transData.transform
    y_pt = [to_px(end)[1] * points_per_px for _, _, end in ends]
    new_y_pt = _spread(y_pt, gap_pt)

    out = []
    for (line, text, end), y0, y1 in zip(ends, y_pt, new_y_pt):
        moved = abs(y1 - y0) > size_pt / 3
        arrowprops = None
        if leader and moved:
            arrowprops = dict(
                arrowstyle="-",
                color=rc["axes.edgecolor"],
                linewidth=0.8,
                shrinkA=1,
                shrinkB=2,
            )
        ann = ax.annotate(
            text,
            xy=end,
            xytext=(offset * (2 if arrowprops else 1), y1 - y0),
            textcoords="offset points",
            ha="left",
            va="center",
            color=color,
            fontsize=fontsize,
            annotation_clip=False,
            arrowprops=arrowprops,
        )
        out.append(ann)

    if remove_legend and ax.get_legend() is not None:
        ax.get_legend().remove()
    return out


def inline_svg(fig: "Figure") -> str:
    """Return ``fig`` as an SVG string whose colors follow the page's theme.

    Draw the figure under ``use("light")``. Its Polytope colors then become CSS, so one
    file serves both themes when it is inlined in a page (the Astro ``PlotSvg`` component
    does that):

    - the ink color becomes ``currentColor``, so text and strokes take the page's text color;
    - the muted ink, the grid, and the page ground become
      ``var(--ply-color-text-muted, ...)``, ``var(--ply-color-rule, ...)`` and
      ``var(--ply-color-bg, ...)``;
    - the eight categorical colors become ``var(--ply-viz-1, ...)`` to ``var(--ply-viz-8, ...)``,
      which the stylesheet sets for each theme. The original light value is the fallback;
    - the text and mono families become ``var(--ply-font-text, ...)`` and
      ``var(--ply-font-mono, ...)``, so labels use the faces the page loads. Math fonts stay.

    Text is kept as text (``svg.fonttype: none``), for readers and crawlers, and the figure
    is saved with a transparent background. The output is repeatable: the same figure gives
    the same string. Colors other than these (a custom color you
    passed to matplotlib) are left as they are.
    """
    _require()
    import io

    light = COLORS["light"]
    swaps = {
        light["text"].lower(): "currentColor",
        light["text_muted"].lower(): f"var(--ply-color-text-muted, {light['text_muted'].lower()})",
        light["rule"].lower(): f"var(--ply-color-rule, {light['rule'].lower()})",
        light["bg"].lower(): f"var(--ply-color-bg, {light['bg'].lower()})",
    }
    for i, color in enumerate(CATEGORICAL["light"], start=1):
        swaps[color.lower()] = f"var(--ply-viz-{i}, {color.lower()})"

    buf = io.StringIO()
    # A fixed hash salt and no date make the output repeatable: the same figure gives the same
    # file, so a committed plot changes only when the plot does.
    with _matplotlib.rc_context({"svg.fonttype": "none", "svg.hashsalt": "polytope"}):
        fig.savefig(buf, format="svg", transparent=True, metadata={"Date": None})
    svg = buf.getvalue()
    # matplotlib writes colors as #rrggbb in style declarations; swap each whole token.
    svg = re.sub(
        r"#[0-9a-fA-F]{6}\b",
        lambda m: swaps.get(m.group(0).lower(), m.group(0)),
        svg,
    )
    return _page_fonts(svg)


# The page loads its text face as "Libre Franklin Variable", so a figure that names
# "Libre Franklin" (or the DejaVu fallback matplotlib drew with) would fall back to Arial.
_TEXT_STACK = "var(--ply-font-text, 'Libre Franklin Variable', 'Libre Franklin', Arial, sans-serif)"
_MONO_STACK = "var(--ply-font-mono, 'JetBrains Mono Variable', 'JetBrains Mono', monospace)"


def _page_fonts(svg: str) -> str:
    """Point the figure's text and mono families at the page's font tokens; math fonts stay."""
    rc = _matplotlib.rcParams
    text = {f.lower() for f in [*rc["font.sans-serif"], "DejaVu Sans", "sans-serif"]}
    mono = {f.lower() for f in [*rc["font.monospace"], "DejaVu Sans Mono", "monospace"]}

    def swap(m: "re.Match[str]") -> str:
        first = m.group(1).split(",")[0].strip().strip("'\"").lower()
        if first in mono:
            return f"font-family: {_MONO_STACK}"
        if first in text:
            return f"font-family: {_TEXT_STACK}"
        return m.group(0)

    return re.sub(r"font-family:\s*([^;\"]+)", swap, svg)


def save_inline_svg(fig: "Figure", path: str | Path) -> Path:
    """Write ``inline_svg(fig)`` to ``path`` and return the path."""
    out = Path(path)
    out.write_text(inline_svg(fig), encoding="utf-8")
    return out


if _matplotlib is not None:
    register_cmaps()
