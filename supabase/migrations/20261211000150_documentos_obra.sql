-- Documentos da obra numa aba só (auditoria de 2026-12-11): além de comprovante, nota,
-- recibo, contrato e outro, o arquivo enviado na obra pode ser ART, projeto, laudo ou
-- memorial. Só amplia a lista; nada existente muda.
alter table public.arquivo drop constraint if exists arquivo_natureza_check;
alter table public.arquivo add constraint arquivo_natureza_check
  check (natureza in ('comprovante', 'nota_fiscal', 'recibo', 'contrato', 'outro', 'art', 'projeto', 'laudo', 'memorial'));
