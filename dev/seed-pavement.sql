-- Base de origem SINTÉTICA para desenvolvimento local. Nunca rode isto na base real: o script apaga e
-- recria as tabelas de origem (ADR 0001). Ele imita os nomes e os tipos do dicionário de dados de
-- 11/12/2026, sem a geometria (a imagem postgres:17-alpine não tem PostGIS).
--
-- Gera Curitiba com 8 bairros, 4 regionais, 30 ruas e 23 meses (2025-01 a 2026-11). A faixa de cada
-- segmento sai de um hash: o mesmo script gera sempre os mesmos números.
BEGIN;

DROP SCHEMA IF EXISTS qualidade_pav CASCADE;
DROP TABLE IF EXISTS public.segmentos_10m, public.dim_div_adm, public.dim_div_reg;

CREATE SCHEMA qualidade_pav;

CREATE TABLE qualidade_pav.fato_rugosidade (
  pk serial PRIMARY KEY,
  ibge_code bigint,
  extensao double precision,
  data_filtro date,
  data_iri date,
  osm_name text,
  osm_id bigint,
  segment_id integer,
  cor smallint,
  cor_texto text
);

CREATE TABLE public.segmentos_10m (
  id serial PRIMARY KEY,
  ibge_code text,
  osm_id bigint,
  segment_id integer,
  trecho_10m_id integer,
  osm_name text,
  length double precision,
  latitude double precision,
  longitude double precision,
  id_div_adm integer,
  id_div_reg integer
);

CREATE TABLE public.dim_div_adm (
  div_adm_id integer PRIMARY KEY,
  div_adm_oficial_id text,
  div_adm_level integer,
  div_adm_group text,
  div_adm_nome text,
  div_adm_nickname text,
  country_id integer,
  municipio_id text,
  parent_adm_div_id integer
);

CREATE TABLE public.dim_div_reg (
  div_reg_id integer PRIMARY KEY,
  div_reg_oficial_id text,
  div_reg_level integer,
  div_reg_group text,
  div_reg_nome text,
  div_reg_nickname text,
  country_id integer,
  municipio_id text,
  parent_reg_div_id integer
);

INSERT INTO public.dim_div_adm
  (div_adm_id, div_adm_level, div_adm_group, div_adm_nome, country_id, municipio_id, parent_adm_div_id)
VALUES
  (1, 1, 'Município', 'CURITIBA', 1, '4106902', NULL),
  (101, 2, 'Bairro', 'CENTRO', 1, '4106902', 1),
  (102, 2, 'Bairro', 'BOM RETIRO', 1, '4106902', 1),
  (103, 2, 'Bairro', 'BATEL', 1, '4106902', 1),
  (104, 2, 'Bairro', 'ÁGUA VERDE', 1, '4106902', 1),
  (105, 2, 'Bairro', 'BOA VISTA', 1, '4106902', 1),
  (106, 2, 'Bairro', 'PORTÃO', 1, '4106902', 1),
  (107, 2, 'Bairro', 'CAJURU', 1, '4106902', 1),
  (108, 2, 'Bairro', 'SANTA FELICIDADE', 1, '4106902', 1);

INSERT INTO public.dim_div_reg
  (div_reg_id, div_reg_level, div_reg_group, div_reg_nome, country_id, municipio_id, parent_reg_div_id)
VALUES
  (201, 1, 'Regional', 'MATRIZ', 1, '4106902', NULL),
  (202, 1, 'Regional', 'BOA VISTA', 1, '4106902', NULL),
  (203, 1, 'Regional', 'PORTÃO', 1, '4106902', NULL),
  (204, 1, 'Regional', 'CAJURU', 1, '4106902', NULL);

-- Cada rua: segmentos de 100 m, bairro, regional e, quando cruza fronteira, o segundo bairro.
CREATE TEMP TABLE dev_streets (
  osm_id bigint, name text, segments int, bairro int, regional int, bairro2 int
) ON COMMIT DROP;

INSERT INTO dev_streets VALUES
  (1000853469, 'Rua Giácomo Gabardo', 6, 102, 201, NULL),
  (1000853470, 'Rua XV de Novembro', 12, 101, 201, NULL),
  (1000853471, 'Avenida Sete de Setembro', 25, 101, 201, 103),
  (1000853472, 'Avenida Marechal Floriano Peixoto', 40, 101, 201, 106),
  (1000853473, 'Rua Marechal Deodoro', 14, 101, 201, NULL),
  (1000853474, 'Avenida Visconde de Guarapuava', 30, 103, 201, 104),
  (1000853475, 'Rua Comendador Araújo', 9, 103, 201, NULL),
  (1000853476, 'Avenida República Argentina', 35, 104, 203, 106),
  (1000853477, 'Rua Brigadeiro Franco', 18, 104, 201, 103),
  (1000853478, 'Avenida Paraná', 28, 105, 202, 102),
  (1000853479, 'Rua Mateus Leme', 22, 102, 201, 105),
  (1000853480, 'Rua Holanda', 7, 105, 202, NULL),
  (1000853481, 'Avenida Anita Garibaldi', 20, 105, 202, NULL),
  (1000853482, 'Rua Konrad Adenauer', 5, 105, 202, NULL),
  (1000853483, 'Avenida Presidente Kennedy', 26, 106, 203, 104),
  (1000853484, 'Rua João Bettega', 33, 106, 203, NULL),
  (1000853485, 'Rua Carlos Klemtz', 15, 106, 203, NULL),
  (1000853486, 'Avenida Salgado Filho', 24, 107, 204, NULL),
  (1000853487, 'Rua Engenheiro Benedito Mário da Silva', 11, 107, 204, NULL),
  (1000853488, 'Avenida Prefeito Maurício Fruet', 19, 107, 204, NULL),
  (1000853489, 'Rua Itaipu', 4, 107, 204, NULL),
  (1000853490, 'Avenida Manoel Ribas', 31, 108, 202, NULL),
  (1000853491, 'Via Vêneto', 8, 108, 202, NULL),
  (1000853492, 'Rua Saint Hilaire', 6, 104, 201, NULL),
  (1000853493, 'Rua Desembargador Motta', 13, 103, 201, 102),
  (1000853494, 'Rua Padre Anchieta', 17, 102, 201, 108),
  (1000853495, 'Travessa Nestor de Castro', 2, 101, 201, NULL),
  (1000853496, 'Alameda Dr. Muricy', 3, 101, 201, NULL),
  (1000853497, 'Rua Amintas de Barros', 10, 101, 201, NULL),
  (1000853498, 'Avenida Iguaçu', 27, 104, 203, 103);

-- Trechos de 10 m. A rua que cruza fronteira passa para o segundo bairro no meio, inclusive no meio
-- de um segmento: é o caso que divide a extensão entre bairros (RN-09).
INSERT INTO public.segmentos_10m
  (ibge_code, osm_id, segment_id, trecho_10m_id, osm_name, length, latitude, longitude, id_div_adm, id_div_reg)
SELECT
  '4106902', s.osm_id, g.seg, t.trecho, s.name, 10.0,
  -25.43 + (s.osm_id % 100) * 0.001, -49.27 + g.seg * 0.0009,
  CASE
    WHEN s.bairro2 IS NULL THEN s.bairro
    WHEN (g.seg - 1) * 10 + t.trecho > s.segments * 5 + 5 THEN s.bairro2
    ELSE s.bairro
  END,
  s.regional
FROM dev_streets s
CROSS JOIN LATERAL generate_series(1, s.segments) AS g(seg)
CROSS JOIN generate_series(1, 10) AS t(trecho);

-- Uma linha por segmento e mês. A faixa parte de uma base do segmento, piora devagar e, de vez em
-- quando, melhora (manutenção). A medição é trimestral, em meses diferentes para cada segmento: nos
-- outros meses a base repete a última (RN-05). `m.measured` é o índice do mês da última medição.
-- `c.grau` vai de 1 (ótimo) a 5 (péssimo); `cor` é o inverso, como no dicionário: 1 = pior, 5 = melhor.
-- Cerca de 10% dos segmentos só entram depois de 2025-06, como a cobertura parcial da malha.
INSERT INTO qualidade_pav.fato_rugosidade
  (ibge_code, extensao, data_filtro, data_iri, osm_name, osm_id, segment_id, cor, cor_texto)
SELECT
  4106902, 100, m.month, (m.month - make_interval(months => (m.idx - q.measured)))::date,
  s.name, s.osm_id, g.seg, (6 - c.grau)::smallint,
  (ARRAY['Ótimo', 'Bom', 'Regular', 'Ruim', 'Péssimo'])[c.grau]
FROM dev_streets s
CROSS JOIN LATERAL generate_series(1, s.segments) AS g(seg)
CROSS JOIN LATERAL (
  SELECT d::date AS month, (row_number() OVER (ORDER BY d) - 1)::int AS idx
  FROM generate_series('2025-01-01'::date, '2026-11-01'::date, interval '1 month') AS d
) AS m
CROSS JOIN LATERAL (
  SELECT m.idx - (m.idx + (s.osm_id + g.seg)::int % 3) % 3 AS measured
) AS q
CROSS JOIN LATERAL (
  SELECT least(5, greatest(1,
    1 + abs(hashtext(s.osm_id || '-' || g.seg)) % 3
      + (q.measured + abs(hashtext(s.name)) % 12) / 16
      - CASE WHEN abs(hashtext(s.osm_id || '-' || g.seg || '-' || q.measured)) % 7 = 0 THEN 2 ELSE 0 END
  )) AS grau
) AS c
WHERE abs(hashtext('cobertura-' || s.osm_id || '-' || g.seg)) % 10 <> 0 OR m.idx >= 6;

CREATE INDEX ON qualidade_pav.fato_rugosidade (ibge_code, data_filtro);
CREATE INDEX ON public.segmentos_10m (ibge_code, osm_id, segment_id);

COMMIT;
