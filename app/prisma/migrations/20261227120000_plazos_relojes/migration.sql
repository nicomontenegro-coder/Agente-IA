-- Plazos de los relojes del BPMN, editables en Ajustes. Se agregan columnas en
-- vez de rehacer la tabla: la fila de la empresa queda intacta.
ALTER TABLE "Empresa" ADD COLUMN "relojRfqDias" INTEGER NOT NULL DEFAULT 7;
ALTER TABLE "Empresa" ADD COLUMN "relojEtdDias" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "Empresa" ADD COLUMN "relojProximaDias" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Empresa" ADD COLUMN "relojOfertaDias" INTEGER NOT NULL DEFAULT 2;
