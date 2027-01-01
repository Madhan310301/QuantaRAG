"""Makes the three sample PDFs for Tarnavel Systems, a company that does not exist.

Every figure is invented here, and the totals are worked out so the documents agree
with each other. Run with: python make_samples.py (needs reportlab and the DejaVu fonts).
"""
import sys
from pathlib import Path

from reportlab.lib.colors import HexColor, black, white
from reportlab.lib.pagesizes import A4, landscape
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen.canvas import Canvas

HERE = Path(__file__).parent
FONTS = Path(sys.argv[1] if len(sys.argv) > 1 else "/usr/share/fonts/truetype/dejavu")
for name, file in {"Serif": "DejaVuSerifCondensed", "SerifB": "DejaVuSerifCondensed-Bold", "Sans": "DejaVuSansCondensed", "SansB": "DejaVuSansCondensed-Bold"}.items():
    pdfmetrics.registerFont(TTFont(name, str(FONTS / f"{file}.ttf")))

TEAL = HexColor("#0b5563")
NOTICE = "SAMPLE: a made-up company with made-up figures, for trying QuantaRAG"

# ---- The figures -----------------------------------------------------------
Q = ["Q1 FY25", "Q2 FY25", "Q3 FY25", "Q4 FY25", "Q1 FY26", "Q2 FY26", "Q3 FY26", "Q4 FY26", "Q1 FY27"]
CLOUD = [2310, 2365, 2440, 2482, 2551, 2628, 2702, 2741, 2858]
PRODUCT = [1180, 1204, 1239, 1251, 1302, 1371, 1455, 1538, 1629]
SOFTWARE = [705, 742, 861, 768, 716, 751, 893, 782, 744]
MARGIN = [14.8, 15.6, 17.1, 15.9, 14.6, 15.8, 17.4, 15.2, 15.7]
DEP = [148, 151, 153, 156, 159, 162, 166, 169, 173]
OTHER = [41, 44, 39, 47, 52, 49, 46, 58, 55]
FIN = [18, 17, 19, 18, 21, 20, 22, 23, 19]
USD = [83.4, 83.8, 84.5, 86.1, 85.6, 87.2, 88.9, 90.3, 91.0]
SHARES = 41.8
ONE_TIME = 212  # closing two offices, Q3 FY26

REV = [a + b + c for a, b, c in zip(CLOUD, PRODUCT, SOFTWARE)]
EBIT = [round(r * m / 100) for r, m in zip(REV, MARGIN)]
EBITDA = [e + d for e, d in zip(EBIT, DEP)]
PBT = [e + o - f for e, o, f in zip(EBIT, OTHER, FIN)]
TAX = [round(p * 0.253) for p in PBT]
NET = [p - t for p, t in zip(PBT, TAX)]
TAX_SAVED = 53
CLOUD_R = [round(c * (m + 0.6) / 100) for c, m in zip(CLOUD, MARGIN)]
PRODUCT_R = [round(c * (m + 1.1) / 100) for c, m in zip(PRODUCT, MARGIN)]
SOFT_R = [e - a - b for e, a, b in zip(EBIT, CLOUD_R, PRODUCT_R)]


def year(row, fy):
    return sum(row[0:4] if fy == 25 else row[4:8])


def n(v):
    if v is None:
        return "-"
    return f"({abs(v):,})" if v < 0 else f"{v:,}"


def eps(v):
    return f"{v / SHARES:.2f}"


def pct(a, b):
    return f"{a / b * 100:.1f}%"


class Page:
    def __init__(self, file, title, wide):
        self.size = landscape(A4) if wide else A4
        self.c = Canvas(str(HERE / file), pagesize=self.size, invariant=1)
        self.c.setTitle(title)
        self.c.setAuthor("Made-up sample for QuantaRAG")
        self.wide, self.no = wide, 0
        self.w, self.h = self.size

    def start(self, heading=None):
        c, self.no = self.c, self.no + 1
        c.setFillColor(HexColor("#a3262a"))
        c.setFont("SansB", 8)
        c.drawCentredString(self.w / 2, self.h - 20, NOTICE)
        c.setFont("Sans", 7.5)
        c.setFillColor(HexColor("#555555"))
        c.drawRightString(self.w - 40, 20, str(self.no))
        c.setFillColor(black)
        self.y = self.h - 52
        if heading:
            c.setFillColor(TEAL)
            c.setFont("SansB", 17)
            c.drawString(44, self.y, heading)
            c.setFillColor(black)
            self.y -= 26

    def text(self, body, size=9.5, font="Sans", gap=5, left=44, width=None):
        width = width or self.w - 2 * left
        line = ""
        for word in body.split():
            if pdfmetrics.stringWidth(f"{line} {word}", font, size) > width:
                self.put(line, size, font, left)
                line = word
            else:
                line = f"{line} {word}".strip()
        self.put(line, size, font, left)
        self.y -= gap

    def put(self, line, size, font, left):
        self.c.setFont(font, size)
        self.c.drawString(left, self.y, line)
        self.y -= size * 1.35

    def centred(self, line, size=9, font="Serif"):
        self.c.setFont(font, size)
        self.c.drawCentredString(self.w / 2, self.y, line)
        self.y -= size * 1.35

    def table(self, corner, heads, rows, first, left=44, size=9, step=15, title=None, unit=None, fonts=("Sans", "SansB")):
        """heads and each row's cells are right-aligned; a row ending in True is a total."""
        c, plain, bold = self.c, *fonts
        right = self.w - left
        col = (right - left - first) / len(heads)
        if title:
            c.setFont(bold, size + 1.5)
            c.drawString(left, self.y, title)
            if unit:
                c.setFont(plain, size - 0.5)
                c.drawRightString(right, self.y, unit)
            self.y -= 8
        depth = max(len(h) for h in heads)
        top = self.y
        height = depth * (size + 2.5) + 7
        if self.wide:
            c.setFillColor(TEAL)
            c.rect(left, top - height, right - left, height, stroke=0, fill=1)
            c.setFillColor(white)
        c.setFont(bold, size)
        c.drawString(left + 5, top - size - 3, corner)
        for i, head in enumerate(heads):
            for k, part in enumerate(head):
                c.drawRightString(left + first + col * (i + 1) - 7, top - (size + 2.5) * (k + 1) - 1, part)
        c.setFillColor(black)
        self.y = top - height
        c.setLineWidth(0.6)
        c.line(left, self.y, right, self.y)
        for name, cells, *total in rows:
            strong = bool(total and total[0])
            base = self.y - step + 4.5
            c.setFont(bold if strong or not cells else plain, size)
            c.drawString(left + (5 if strong or not cells else 14), base, name)
            for i, cell in enumerate(cells):
                c.drawRightString(left + first + col * (i + 1) - 7, base, cell)
            self.y -= step
            c.setLineWidth(0.7 if strong else 0.2)
            c.line(left, self.y, right, self.y)
        if not self.wide:
            c.setLineWidth(0.8)
            c.rect(left, self.y, right - left, top - self.y)
            for i in range(len(heads)):
                c.line(left + first + col * i, self.y, left + first + col * i, top)
        self.y -= 20

    def end(self):
        self.c.showPage()

    def save(self):
        self.c.save()


# ---- Q1 FY27 results filing --------------------------------------------------
def statement(p, pick, extra):
    """Statement of results for the columns Q1 FY27, Q4 FY26, Q1 FY26 and FY26."""
    rev, other, emp, out, fin, dep, pbt, one, tax = pick
    spend = [r + o - b for r, o, b in zip(rev, other, pbt)]
    rest = [s - a - b - c - d for s, a, b, c, d in zip(spend, emp, out, fin, dep)]
    after = [b - x for b, x in zip(pbt, one)]
    net = [b - t for b, t in zip(after, tax)]
    f = lambda row: [n(v) for v in row]
    rows = [
        ("Revenue", []),
        ("Revenue from operations", f(rev)),
        ("Other income", f(other)),
        ("Total income", f([a + b for a, b in zip(rev, other)]), True),
        ("Expenses", []),
        ("Employee benefits expense", f(emp)),
        ("Outsourcing costs", f(out)),
        ("Finance costs", f(fin)),
        ("Depreciation and amortization expense", f(dep)),
        ("Other expenses", f(rest)),
        ("Total expenses", f(spend), True),
        ("Profit before exceptional item and tax", f(pbt), True),
        ("Exceptional item: one-time cost of closing two offices", f([x or None for x in one])),
        ("Profit before tax", f(after), True),
        ("Total tax expense", f(tax)),
        ("Profit for the period/ year", f(net), True),
    ]
    if extra:
        rows += [
            ("Earnings per equity share of ₹ 5 each", []),
            ("Basic (in ₹)", [f"{v / (SHARES - 0.1):.2f}" for v in net]),
            ("Diluted (in ₹)", [eps(v) for v in net]),
            ("Interim dividend per share (in ₹)", ["6", "5", "5", "21"]),
        ]
    p.table("Particulars", HEADS, rows, 262, size=8.2, step=17, fonts=("Serif", "SerifB"))
    return net


HEADS = [["30 June", "2026", "(Unaudited)"], ["31 March", "2026", "(Audited)"], ["30 June", "2025", "(Unaudited)"], ["31 March", "2026", "(Audited)"]]


def four(row):
    return [row[8], row[7], row[4], year(row, 26)]


def letterhead(p):
    p.start()
    p.centred("TARNAVEL SYSTEMS LIMITED", 12, "SerifB")
    p.centred("A made-up company. It has no office, shares, website or staff.", 8.5)
    p.y -= 14


def spans(p, title):
    p.c.setFont("Serif", 8.5)
    p.c.drawRightString(p.w - 44, p.y, "(₹ in crores)")
    p.text(title, 10.5, "SerifB", gap=0)
    left, right, first = 44, p.w - 44, 262
    col = (right - left - first) / 4
    p.y -= 10
    p.c.setFont("SerifB", 8.2)
    p.c.drawCentredString(left + first + col * 1.5, p.y, "Three months ended")
    p.c.drawCentredString(left + first + col * 3.5, p.y, "Year ended")
    p.y -= 8


def filing():
    p = Page("tarnavel-q1-fy27-results-filing.pdf", "Tarnavel Systems: results for the quarter ended June 30, 2026 (made-up sample)", False)
    letterhead(p)
    p.text("July 16, 2026", 10.5, "Serif", 12)
    p.text("Outcome of the Board Meeting of Tarnavel Systems Limited", 12, "SerifB", 10)
    for t in [
        "The Board of Directors met today and approved the financial results of Tarnavel Systems Limited for the quarter ended June 30, 2026.",
        "The Board declared an interim dividend of ₹ 6 per equity share of ₹ 5 each for the financial year 2026-27.",
        "The record date for the interim dividend is July 22, 2026. The dividend will be paid on August 4, 2026.",
        "The consolidated results, segment information and standalone results follow.",
    ]:
        p.text(t, 11, "Serif", 9)
    p.end()

    letterhead(p)
    spans(p, "Consolidated Statement of Financial Results")
    emp = [round(r * 0.565) for r in REV]
    out = [round(r * 0.137) for r in REV]
    one = [0, 0, 0, ONE_TIME]
    tax = four(TAX)
    tax[3] -= TAX_SAVED
    net = statement(p, (four(REV), four(OTHER), four(emp), four(out), four(FIN), four(DEP), four(PBT), one, tax), True)
    p.end()

    letterhead(p)
    spans(p, "Segment Information of Consolidated Financial Results")
    f = lambda row: [n(v) for v in four(row)]
    p.table("Particulars", HEADS, [
        ("Segment revenues", []),
        ("Cloud Services", f(CLOUD)),
        ("Product Engineering", f(PRODUCT)),
        ("Software Products", f(SOFTWARE)),
        ("Total", f(REV), True),
        ("Segment results", []),
        ("Cloud Services", f(CLOUD_R)),
        ("Product Engineering", f(PRODUCT_R)),
        ("Software Products", f(SOFT_R)),
        ("Total", f(EBIT), True),
        ("Finance costs", [n(-v) for v in four(FIN)]),
        ("Other income", f(OTHER)),
        ("One-time cost of closing two offices", [n(-v if v else None) for v in one]),
        ("Profit before tax", [n(a - b) for a, b in zip(four(PBT), one)], True),
        ("Total tax expense", [n(-v) for v in tax]),
        ("Profit for the period/ year", [n(v) for v in net], True),
    ], 262, size=8.2, step=17, fonts=("Serif", "SerifB"))
    p.end()

    letterhead(p)
    spans(p, "Standalone Statement of Financial Results")
    own = lambda row, share: [round(v * share) for v in row]
    r1, o1, f1, d1, e1 = own(REV, 0.43), own(OTHER, 0.7), own(FIN, 0.3), own(DEP, 0.5), own(EBIT, 0.52)
    b1 = [e + o - x for e, o, x in zip(e1, o1, f1)]
    statement(p, (four(r1), four(o1), four(own(r1, 0.52)), four(own(r1, 0.11)), four(f1), four(d1), four(b1), [0] * 4, four(own(b1, 0.25))), False)
    p.end()

    letterhead(p)
    p.text("Notes", 11, "SerifB", 6)
    for t in [
        "1. The results were reviewed by the Audit Committee and approved by the Board of Directors on July 16, 2026.",
        f"2. In the quarter ended December 31, 2025, the group closed two offices at a one-time cost of ₹ {ONE_TIME} crores (₹ {ONE_TIME - TAX_SAVED} crores after tax). It is shown as an exceptional item.",
        "3. The figures for the quarter ended March 31, 2026 are the difference between the audited figures for the year and the published figures for the first nine months.",
    ]:
        p.text(t, 10.5, "Serif", 7)
    p.end()
    p.save()


# ---- Investor releases -------------------------------------------------------
def release(file, title, now, count, years, page_one, outlook):
    """A release covering `count` quarters up to index `now`, and the full years given."""
    p = Page(file, f"Tarnavel Systems {title} (made-up sample)", True)
    at = list(range(now - count + 1, now + 1))
    heads = [[Q[i]] for i in at] + [[f"FY{y}"] for y in years]
    row = lambda r: [n(r[i]) for i in at] + [n(year(r, y)) for y in years]
    share = lambda a, b: [pct(a[i], b[i]) for i in at] + [pct(year(a, y), year(b, y)) for y in years]
    usd = lambda r: [r[i] * 10 / USD[i] for i in range(len(Q))]
    usd_row = lambda r: [f"{round(usd(r)[i]):,}" for i in at] + [f"{round(year(usd(r), y)):,}" for y in years]
    star = lambda cells: [f"{c}*" if years and (i < count and at[i] == 6 or i == count + len(years) - 1) else c for i, c in enumerate(cells)]

    p.start()
    p.c.setFillColor(TEAL)
    p.c.rect(0, 0, 14, p.h, stroke=0, fill=1)
    p.c.setFont("SansB", 30)
    p.c.drawString(44, p.h - 120, "Tarnavel Systems Limited")
    p.c.setFont("Sans", 19)
    p.c.drawString(44, p.h - 150, title)
    p.c.setFillColor(black)
    p.y = p.h - 205
    for t in page_one:
        p.text(t, 12.5, gap=9, width=620)
    p.end()

    first = 190
    p.start("Performance in rupees")
    p.table("₹ crore", heads, [
        ("Revenue", row(REV), True),
        ("EBITDA", row(EBITDA)),
        ("EBITDA margin", share(EBITDA, REV)),
        ("EBIT", row(EBIT)),
        ("EBIT margin", share(EBIT, REV)),
        ("Net income", star(row(NET)), True),
        ("Net income margin", star(share(NET, REV))),
        ("Diluted EPS (₹)", star([eps(NET[i]) for i in at] + [eps(year(NET, y)) for y in years])),
    ], first, size=10, step=24)
    if years:
        with_cost = NET[6] - ONE_TIME + TAX_SAVED
        whole = year(NET, 26) - ONE_TIME + TAX_SAVED
        p.text(f"* Excludes the one-time cost of closing two offices. Including it, net income was ₹{with_cost:,} crore in Q3 FY26 and ₹{whole:,} crore in FY26.", 9)
    p.end()

    p.start("Performance in US dollars")
    p.table("US$ million", heads, [("Revenue", usd_row(REV), True), ("EBIT", usd_row(EBIT)), ("Net income", star(usd_row(NET)), True)], first, size=10, step=24)
    p.end()

    p.start("Segments")
    p.table("₹ crore", heads, [("Cloud Services revenue", row(CLOUD)), ("Product Engineering revenue", row(PRODUCT)), ("Software Products revenue", row(SOFTWARE)), ("Total revenue", row(REV), True)], first, size=10, step=24, title="Revenue by segment")
    p.table("Margin", heads, [("Cloud Services margin", share(CLOUD_R, CLOUD)), ("Product Engineering margin", share(PRODUCT_R, PRODUCT)), ("Software Products margin", share(SOFT_R, SOFTWARE)), ("EBIT margin", share(EBIT, REV), True)], first, size=10, step=24, title="EBIT margin by segment")
    p.end()

    quarters = [[Q[i]] for i in at]
    pick = lambda r: [r[i] for i in at]
    p.start("Where revenue comes from")
    amer = [54.1, 54.0, 53.6, 53.2, 52.7, 52.1, 51.8, 51.4, 51.0]
    euro = [27.3, 27.2, 27.5, 27.6, 27.9, 28.3, 28.4, 28.6, 28.9]
    india = [6.2, 6.3, 6.5, 6.6, 6.8, 6.9, 7.1, 7.4, 7.5]
    other = [round(100 - a - b - c, 1) for a, b, c in zip(amer, euro, india)]
    pc = lambda r: [f"{v:.1f}%" for v in pick(r)]
    p.table("Share of revenue", quarters, [("Americas", pc(amer)), ("Europe", pc(euro)), ("India", pc(india)), ("Rest of the world", pc(other))], first, size=10, step=22, title="Revenue share by geography")
    top5 = [13.9, 13.7, 13.8, 13.5, 13.1, 12.9, 12.6, 12.4, 12.2]
    top10 = [22.8, 22.6, 22.7, 22.1, 21.8, 21.5, 21.1, 20.7, 20.4]
    p.table("Share of revenue", quarters, [("Top 5 clients", pc(top5)), ("Top 10 clients", pc(top10))], first, size=10, step=22, title="Client concentration")
    p.end()

    p.start("People")
    staff = [31240, 31515, 32060, 32418, 32390, 32875, 33640, 34212, 34790]
    fresh = [310, 620, 540, 285, 260, 715, 660, 342, 405]
    left = [13.4, 13.1, 12.8, 12.6, 12.9, 12.3, 11.7, 11.4, 11.2]
    women = [31.1, 31.3, 31.6, 31.8, 32.0, 32.3, 32.5, 32.9, 33.0]
    p.table("Headcount", quarters, [("Total employees", [n(v) for v in pick(staff)], True), ("Freshers added", [n(v) for v in pick(fresh)]), ("Women employees", pc(women)), ("Attrition rate (last twelve months)", pc(left))], first, size=10, step=24)
    p.end()

    if years:
        fy = [["FY25"], ["FY26"]]
        op, cap = [2874, 3126], [402, 455]
        p.start("Cash and balance sheet")
        p.table("₹ crore", fy, [("Operating cash flow", [n(v) for v in op]), ("Capital expenditure", [n(-v) for v in cap]), ("Free cash flow", [n(a - b) for a, b in zip(op, cap)], True)], 330, size=10, step=24, title="Cash flow for the year ended 31 March")
        ends = [["31 March 2025"], ["31 March 2026"]]
        p.table("₹ crore", ends, [("Cash and cash equivalents", ["1,846", "2,095"]), ("Total borrowings", ["214", "163"]), ("Total assets", ["15,920", "17,384"]), ("Total equity", ["10,662", "11,518"])], 330, size=10, step=24, title="Balance sheet")
        p.end()

    p.start("Outlook")
    for t in outlook:
        p.text(t, 12.5, gap=9, width=680)
    p.end()
    p.save()


def grew(row, a, b):
    return f"{(row[a] / row[b] - 1) * 100:.1f}%"


filing()
release(
    "tarnavel-q4-fy26-investor-release.pdf", "Q4 & Annual FY 2026 Investor Release", 7, 5, [25, 26],
    [
        "April 21, 2026",
        f"Revenue for the year was ₹{year(REV, 26):,} crore, up {(year(REV, 26) / year(REV, 25) - 1) * 100:.1f}% on the year before.",
        f"Revenue for the quarter was ₹{REV[7]:,} crore, up {grew(REV, 7, 3)} year on year. EBIT margin was {pct(EBIT[7], REV[7])}.",
        "Total contract value (TCV) of new deal wins in Q4 FY26 was US$ 268 million, from 14 large deals.",
        "“Clients are still careful with new spending, but long projects are moving again,” the company said.",
    ],
    [
        "For FY27, the company expects revenue growth of 8.0% - 10.0% in constant currency.",
        "The company expects an EBIT margin of 15.5% - 16.5% for FY27.",
        "Demand is uneven. Clients in retail are delaying new projects, while banks are spending more on moving older systems to the cloud.",
    ],
)
release(
    "tarnavel-q1-fy26-investor-release.pdf", "Q1 FY26 Investor Release", 4, 5, [],
    [
        "July 15, 2025",
        f"Revenue for the quarter was ₹{REV[4]:,} crore, up {grew(REV, 4, 0)} year on year. EBIT margin was {pct(EBIT[4], REV[4])}.",
        "Total contract value (TCV) of new deal wins in Q1 FY26 was US$ 191 million, from 9 large deals.",
    ],
    ["For FY26, the company expects revenue growth of 9.0% - 11.0% in constant currency.", "Two large projects that were on hold last year have started again."],
)
if "--show" in sys.argv:
    for name in ["REV", "EBITDA", "EBIT", "PBT", "TAX", "NET"]:
        print(name, globals()[name], year(globals()[name], 25), year(globals()[name], 26))
