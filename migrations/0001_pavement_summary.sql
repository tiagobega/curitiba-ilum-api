-- Resumo mensal da qualidade do pavimento (ADR 0005). Fica na base propria do servico, nunca na base
-- de origem. Quem grava e o job `pavement.refresh-summary`; a API so le.

-- Um mes carregado. `source_fingerprint` identifica o conteudo da origem no momento da carga: se ele
-- mudar la, o job recarrega o mes.
CREATE TABLE pavement_month (
    ibge_code           INTEGER NOT NULL,
    reference_month     DATE NOT NULL CHECK (EXTRACT(DAY FROM reference_month) = 1),
    source_fingerprint  TEXT NOT NULL,
    evaluated_meters    DOUBLE PRECISION NOT NULL,
    loaded_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (ibge_code, reference_month)
);

-- Uma peca: a parte de um segmento de 100 m que esta num par de divisoes, num mes. A soma de `meters`
-- de um mes e a extensao avaliada da cidade.
CREATE TABLE pavement_piece (
    ibge_code                   INTEGER NOT NULL,
    reference_month             DATE NOT NULL,
    osm_id                      BIGINT NOT NULL,
    segment_id                  INTEGER NOT NULL,
    administrative_division_id  BIGINT,
    regional_division_id        BIGINT,
    band                        TEXT NOT NULL
        CHECK (band IN ('excellent', 'good', 'fair', 'poor', 'very_poor')),
    street                      TEXT,
    -- Extensao do logradouro na cidade, no mes (RN-10): nao depende do filtro, por isso ja vem pronta.
    street_meters               DOUBLE PRECISION NOT NULL,
    meters                      DOUBLE PRECISION NOT NULL,
    measured_on                 DATE,
    FOREIGN KEY (ibge_code, reference_month)
        REFERENCES pavement_month (ibge_code, reference_month) ON DELETE CASCADE
);

CREATE INDEX pavement_piece_month ON pavement_piece (ibge_code, reference_month);

-- As divisoes que os segmentos da cidade usam, com as ancestrais.
CREATE TABLE pavement_division (
    ibge_code   INTEGER NOT NULL,
    system      TEXT NOT NULL CHECK (system IN ('administrative', 'regional')),
    id          BIGINT NOT NULL,
    name        TEXT NOT NULL,
    nickname    TEXT,
    level       INTEGER NOT NULL,
    level_name  TEXT,
    parent_id   BIGINT,
    PRIMARY KEY (ibge_code, system, id)
);
