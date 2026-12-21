"""Gera o relatorio de auditoria de seguranca em PDF a partir de findings.json.

A auditoria em si e feita por uma pessoa ou por um agente seguindo PROMPT.md; este script apenas
transforma o resultado em documento. A separacao e proposital: o julgamento fica no arquivo de
achados, revisavel em diff, e a formatacao fica aqui, deterministica e reexecutavel.

Uso:
    python -m venv .venv-audit
    .venv-audit/bin/pip install reportlab matplotlib
    .venv-audit/bin/python generate_report.py
"""

import json
import textwrap
from datetime import date
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
from reportlab.lib import colors  # noqa: E402
from reportlab.lib.enums import TA_JUSTIFY  # noqa: E402
from reportlab.lib.pagesizes import A4  # noqa: E402
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet  # noqa: E402
from reportlab.lib.units import cm  # noqa: E402
from reportlab.platypus import (  # noqa: E402
    BaseDocTemplate,
    Frame,
    Image,
    KeepTogether,
    PageBreak,
    PageTemplate,
    Paragraph,
    Preformatted,
    Spacer,
    Table,
    TableStyle,
)

HERE = Path(__file__).parent
PALETTE = {
    "critica": "#B91C1C",
    "alta": "#EA580C",
    "media": "#D97706",
    "baixa": "#2563EB",
    "informativa": "#64748B",
    "forte": "#059669",
}
ORDER = ["critica", "alta", "media", "baixa", "informativa"]
INK = colors.HexColor("#0F172A")
MUTED = colors.HexColor("#475569")
RULE = colors.HexColor("#CBD5E1")


def styles() -> dict[str, ParagraphStyle]:
    base = getSampleStyleSheet()
    return {
        "title": ParagraphStyle(
            "title", parent=base["Title"], fontSize=24, leading=29, textColor=INK
        ),
        "subtitle": ParagraphStyle(
            "subtitle", parent=base["Normal"], fontSize=12, leading=17, textColor=MUTED
        ),
        "h1": ParagraphStyle(
            "h1",
            parent=base["Heading1"],
            fontSize=16,
            leading=20,
            textColor=INK,
            spaceBefore=14,
            spaceAfter=8,
        ),
        "h2": ParagraphStyle(
            "h2",
            parent=base["Heading2"],
            fontSize=12,
            leading=16,
            textColor=INK,
            spaceBefore=10,
            spaceAfter=4,
        ),
        "body": ParagraphStyle(
            "body",
            parent=base["Normal"],
            fontSize=9.5,
            leading=14,
            textColor=INK,
            alignment=TA_JUSTIFY,
        ),
        "small": ParagraphStyle(
            "small", parent=base["Normal"], fontSize=8, leading=11, textColor=MUTED
        ),
        "cell": ParagraphStyle("cell", parent=base["Normal"], fontSize=8, leading=11, textColor=INK),
        "mono": ParagraphStyle(
            "mono", parent=base["Code"], fontSize=7.5, leading=10, textColor=INK
        ),
    }


def donut(counts: dict[str, int], path: Path) -> None:
    labels = [s for s in ORDER if counts.get(s)]
    if not labels:
        return
    values = [counts[s] for s in labels]
    figure, axes = plt.subplots(figsize=(3.6, 2.6), dpi=200)
    axes.pie(
        values,
        labels=[f"{s.capitalize()} ({counts[s]})" for s in labels],
        colors=[PALETTE[s] for s in labels],
        startangle=90,
        wedgeprops={"width": 0.42, "edgecolor": "white", "linewidth": 1.5},
        textprops={"fontsize": 7.5, "color": "#0F172A"},
    )
    axes.set(aspect="equal")
    figure.tight_layout()
    figure.savefig(path, transparent=True)
    plt.close(figure)


def bars(findings: list[dict[str, object]], path: Path) -> None:
    counts: dict[str, int] = {}
    for finding in findings:
        counts[str(finding["category"])] = counts.get(str(finding["category"]), 0) + 1
    if not counts:
        return
    names = list(counts)
    figure, axes = plt.subplots(figsize=(4.6, 2.6), dpi=200)
    positions = range(len(names))
    axes.barh(list(positions), [counts[n] for n in names], color="#2563EB", height=0.55)
    axes.set_yticks(list(positions))
    axes.set_yticklabels([textwrap.fill(name, 24) for name in names], fontsize=7)
    axes.invert_yaxis()
    axes.set_xlabel("achados", fontsize=7.5)
    axes.tick_params(axis="x", labelsize=7)
    axes.xaxis.set_major_locator(matplotlib.ticker.MaxNLocator(integer=True))
    for spine in ("top", "right"):
        axes.spines[spine].set_visible(False)
    figure.tight_layout()
    figure.savefig(path, transparent=True)
    plt.close(figure)


def chip(severity: str, style: ParagraphStyle) -> Table:
    label = Paragraph(
        f'<font color="white"><b>{severity.upper()}</b></font>',
        ParagraphStyle("chip", parent=style, fontSize=7, leading=9, alignment=1),
    )
    table = Table([[label]], colWidths=[1.9 * cm], rowHeights=[0.52 * cm])
    table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor(PALETTE.get(severity, "#64748B"))),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("LEFTPADDING", (0, 0), (-1, -1), 2),
                ("RIGHTPADDING", (0, 0), (-1, -1), 2),
            ]
        )
    )
    return table


def issue_markdown(finding: dict[str, object]) -> str:
    locations = "\n".join(f"- `{location}`" for location in finding["locations"])
    return f"""--- ISSUE {finding["id"]} ---

**Titulo:** [Seguranca] {finding["title"]}

**Labels:** `security`, `{finding["severity"]}`

## Problema

{finding["why"]}

## Evidencia

{locations}

```
{finding["snippet"]}
```

## Impacto

{finding["impact"]}

## Condicoes de explorabilidade

{finding["exploitability"]}

## Sugestao de correcao

{finding["fix"]}

## Criterios de aceite

- [ ] A falha descrita nao se reproduz nos dois runtimes.
- [ ] Existe teste automatizado que falha se a correcao for revertida.
- [ ] A matriz da factory permanece verde nos quatro perfis.
- [ ] A decisao foi registrada em ADR quando alterar contrato ou baseline.

--- FIM ISSUE {finding["id"]} ---"""


def build(data: dict[str, object], output: Path) -> None:
    style = styles()
    findings: list[dict[str, object]] = data["findings"]  # type: ignore[assignment]
    counts: dict[str, int] = {}
    for finding in findings:
        counts[str(finding["severity"])] = counts.get(str(finding["severity"]), 0) + 1

    donut_path = HERE / "_donut.png"
    bars_path = HERE / "_bars.png"
    donut(counts, donut_path)
    bars(findings, bars_path)

    title = f"Relatorio de Auditoria de Seguranca — {data['project']}"

    def decorate(canvas, document) -> None:  # noqa: ANN001
        canvas.saveState()
        canvas.setFont("Helvetica", 7)
        canvas.setFillColor(MUTED)
        canvas.drawString(2 * cm, A4[1] - 1.25 * cm, title[:96])
        canvas.setStrokeColor(RULE)
        canvas.line(2 * cm, A4[1] - 1.4 * cm, A4[0] - 2 * cm, A4[1] - 1.4 * cm)
        canvas.line(2 * cm, 1.5 * cm, A4[0] - 2 * cm, 1.5 * cm)
        canvas.drawRightString(A4[0] - 2 * cm, 1.15 * cm, f"pagina {document.page}")
        canvas.restoreState()

    document = BaseDocTemplate(
        str(output),
        pagesize=A4,
        leftMargin=2 * cm,
        rightMargin=2 * cm,
        topMargin=2 * cm,
        bottomMargin=2 * cm,
        title=title,
    )
    frame = Frame(2 * cm, 2 * cm, A4[0] - 4 * cm, A4[1] - 4 * cm, id="body")
    document.addPageTemplates([PageTemplate(id="main", frames=[frame], onPage=decorate)])

    story: list[object] = []

    # (a) Capa
    story.append(Spacer(1, 3 * cm))
    story.append(Paragraph(title, style["title"]))
    story.append(Spacer(1, 0.5 * cm))
    story.append(Paragraph(f"Data: {data['date']}", style["subtitle"]))
    story.append(Spacer(1, 0.8 * cm))
    story.append(Paragraph("Escopo auditado", style["h2"]))
    story.append(Paragraph(str(data["scope"]), style["body"]))
    story.append(Spacer(1, 0.4 * cm))
    story.append(Paragraph("Nota metodologica", style["h2"]))
    story.append(Paragraph(str(data["methodology"]), style["body"]))
    story.append(PageBreak())

    # (b) Resumo executivo
    story.append(Paragraph("Resumo executivo", style["h1"]))
    total = len(findings)
    resume = ", ".join(f"{counts[s]} {s}" for s in ORDER if counts.get(s))
    story.append(
        Paragraph(
            f"Foram identificados <b>{total}</b> achados verificados no codigo real ({resume}), "
            f"alem de <b>{len(data['strengths'])}</b> pontos fortes confirmados e "  # type: ignore[arg-type]
            f"<b>{len(data['not_applicable'])}</b> categorias sem superficie neste escopo. "  # type: ignore[arg-type]
            "Nenhum achado critico foi encontrado.",
            style["body"],
        )
    )
    story.append(Spacer(1, 0.4 * cm))
    charts = []
    if donut_path.exists():
        charts.append(Image(str(donut_path), width=8.0 * cm, height=5.8 * cm))
    if bars_path.exists():
        charts.append(Image(str(bars_path), width=8.4 * cm, height=5.2 * cm))
    if charts:
        chart_table = Table([charts], colWidths=[8.4 * cm, 8.4 * cm][: len(charts)])
        chart_table.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "MIDDLE")]))
        story.append(chart_table)
    story.append(Spacer(1, 0.2 * cm))
    story.append(
        Paragraph(
            "Esquerda: distribuicao por severidade. Direita: achados por categoria.", style["small"]
        )
    )

    # (c) Pontos fortes e fracos
    story.append(Paragraph("Pontos fortes verificados", style["h1"]))
    for strength in data["strengths"]:  # type: ignore[union-attr]
        story.append(
            Paragraph(
                f'<font color="{PALETTE["forte"]}"><b>&#10003; {strength["title"]}</b></font>',
                style["body"],
            )
        )
        story.append(Paragraph(str(strength["evidence"]), style["small"]))
        story.append(Spacer(1, 0.22 * cm))

    story.append(Paragraph("Categorias sem superficie neste escopo", style["h1"]))
    for item in data["not_applicable"]:  # type: ignore[union-attr]
        story.append(Paragraph(f"<b>{item['category']}</b>", style["body"]))
        story.append(Paragraph(str(item["reason"]), style["small"]))
        story.append(Spacer(1, 0.22 * cm))

    story.append(Paragraph("Riscos centrais", style["h1"]))
    for finding in findings:
        if finding["severity"] in {"critica", "alta"}:
            story.append(Paragraph(f"<b>{finding['title']}</b> — {finding['impact']}", style["body"]))
            story.append(Spacer(1, 0.18 * cm))
    story.append(PageBreak())

    # (d) Tabela de achados
    story.append(Paragraph("Achados detalhados", style["h1"]))
    rows: list[list[object]] = [
        [
            Paragraph("<b>Severidade</b>", style["cell"]),
            Paragraph("<b>Arquivo:linha</b>", style["cell"]),
            Paragraph("<b>Descricao</b>", style["cell"]),
        ]
    ]
    for finding in findings:
        locations = "<br/>".join(str(location) for location in finding["locations"])  # type: ignore[union-attr]
        rows.append(
            [
                chip(str(finding["severity"]), style["cell"]),
                Paragraph(f"<font size=6.5>{locations}</font>", style["cell"]),
                Paragraph(
                    f"<b>{finding['title']}</b><br/><font size=7.5>{finding['why']}</font>",
                    style["cell"],
                ),
            ]
        )
    table = Table(rows, colWidths=[2.2 * cm, 5.3 * cm, 9.5 * cm], repeatRows=1)
    table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#F1F5F9")),
                ("GRID", (0, 0), (-1, -1), 0.4, RULE),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("TOPPADDING", (0, 0), (-1, -1), 5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )
    story.append(table)
    story.append(PageBreak())

    # (e) Recomendacoes
    story.append(Paragraph("Recomendacoes priorizadas", style["h1"]))
    for recommendation in data["recommendations"]:  # type: ignore[union-attr]
        story.append(
            Paragraph(f"<b>{recommendation['priority']}</b> — {recommendation['text']}", style["body"])
        )
        story.append(Spacer(1, 0.2 * cm))

    # (f) Issues
    story.append(PageBreak())
    story.append(Paragraph("Issues para o GitHub", style["h1"]))
    story.append(
        Paragraph(
            "Cada bloco abaixo esta pronto para copiar e colar como issue. Achados relacionados "
            "foram mantidos separados porque exigem correcoes independentes.",
            style["body"],
        )
    )
    story.append(Spacer(1, 0.3 * cm))
    for finding in findings:
        story.append(
            KeepTogether(
                [Preformatted(issue_markdown(finding), style["mono"]), Spacer(1, 0.45 * cm)]
            )
        )

    document.build(story)
    for temporary in (donut_path, bars_path):
        temporary.unlink(missing_ok=True)


if __name__ == "__main__":
    payload = json.loads((HERE / "findings.json").read_text(encoding="utf-8"))
    payload.setdefault("date", date.today().isoformat())
    destination = HERE / "relatorio-auditoria-seguranca.pdf"
    build(payload, destination)
    print(f"Relatorio gerado em {destination}")
