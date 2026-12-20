"""Check the real header HTML after pagination, including text extraction."""
import re
from pathlib import Path
from subprocess import check_output
import pymupdf as pdf

html = check_output(["bun", "scripts/sheet-fixture.js"], text=True)
css = """body{font-family:sans-serif;color:#142f40;font-size:10pt}
h2{font-size:20pt;color:#146356}
table{width:100%;margin-bottom:14pt;border-collapse:collapse}
td,th{padding:5pt;text-align:left;border-bottom:1px solid #dfe7ea}
th{background:#e2f2ef}dt,small{font-size:8pt;color:#436077}
dd{font-weight:bold;margin:0}"""
path = Path("output/pdf/cost-sheet.pdf")
path.parent.mkdir(parents=True, exist_ok=True)
try:
    from weasyprint import HTML
except ImportError:
    # MuPDF lacks CSS Grid. Preserve the same four columns and all text.
    def grid(match):
        cells = re.findall(r"<div><dt>(.*?)</dt><dd>(.*?)</dd></div>",match[1])
        rows = ["<td width='25%'><small>"+k+"</small><br><b>"+v+"</b></td>" for k,v in cells]
        return "<table>"+"".join("<tr>"+"".join(rows[i:i+4])+"</tr>" for i in range(0,len(rows),4))+"</table>"
    story = pdf.Story(html=re.sub(r"<dl>(.*?)</dl>",grid,html),user_css=css)
    with pdf.DocumentWriter(str(path)) as writer:
        story.write(writer,lambda *_:(pdf.paper_rect("a4"),pdf.Rect(28,26,567,818),None))
else:
    css += Path("review.css").read_text()
    HTML(string="<style>"+css+"</style>"+html).write_pdf(path)
with pdf.open(path) as doc:
    text = " ".join(" ".join(page.get_text() for page in doc).split())
    assert len(doc)==1, len(doc)
    for token in ["Cost Sheet","TEST-27","1st day","Variante 1","2027-05-31","Display Dates","2027-05-25","4000"]:
        assert token in text, (token,text)
    assert text.endswith("2027-05-25"),text
    for token in ["INTERDIT","Hébergement","Frais","Vente","Accommodation","Témoin","Repas","Excursion"]:
        assert token not in text, token
    print("Cost Sheet · 1 page · en-tête vérifié")
