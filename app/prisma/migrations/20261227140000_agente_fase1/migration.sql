-- AlterTable
ALTER TABLE "ChatMensaje" ADD COLUMN "pantalla" TEXT;

-- AlterTable
ALTER TABLE "Empresa" ADD COLUMN "margenMinimoPct" REAL;

-- CreateTable
CREATE TABLE "BitacoraAgente" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "creadoEn" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "turno" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "texto" TEXT NOT NULL,
    "detalle" TEXT,
    "propuestaId" TEXT,
    "pantalla" TEXT
);

-- CreateTable
CREATE TABLE "Historico" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "origen" TEXT NOT NULL,
    "referencia" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "fecha" DATETIME NOT NULL,
    "titulo" TEXT NOT NULL,
    "descripcion" TEXT,
    "monto" REAL,
    "moneda" TEXT,
    "detalle" TEXT,
    "importadoEn" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateIndex
CREATE INDEX "Historico_tipo_fecha_idx" ON "Historico"("tipo", "fecha");

-- CreateIndex
CREATE UNIQUE INDEX "Historico_origen_referencia_key" ON "Historico"("origen", "referencia");

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Cotizacion" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "invitacionId" TEXT NOT NULL,
    "recibidaEl" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "referencia" TEXT,
    "moneda" TEXT NOT NULL DEFAULT 'USD',
    "incoterm" TEXT NOT NULL,
    "lugar" TEXT,
    "leadTimeDias" INTEGER,
    "validezDias" INTEGER,
    "moq" TEXT,
    "aceptaCartaCredito" BOOLEAN,
    "notas" TEXT,
    "archivo" TEXT,
    "archivoNombre" TEXT,
    "subtotalDocumento" REAL,
    "gastosDocumento" REAL,
    "totalDocumento" REAL,
    "estado" TEXT NOT NULL DEFAULT 'RECIBIDA',
    "motivoEstado" TEXT,
    "estadoEn" DATETIME,
    CONSTRAINT "Cotizacion_invitacionId_fkey" FOREIGN KEY ("invitacionId") REFERENCES "Invitacion" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_Cotizacion" ("aceptaCartaCredito", "archivo", "archivoNombre", "gastosDocumento", "id", "incoterm", "invitacionId", "leadTimeDias", "lugar", "moneda", "moq", "notas", "recibidaEl", "referencia", "subtotalDocumento", "totalDocumento", "validezDias") SELECT "aceptaCartaCredito", "archivo", "archivoNombre", "gastosDocumento", "id", "incoterm", "invitacionId", "leadTimeDias", "lugar", "moneda", "moq", "notas", "recibidaEl", "referencia", "subtotalDocumento", "totalDocumento", "validezDias" FROM "Cotizacion";
DROP TABLE "Cotizacion";
ALTER TABLE "new_Cotizacion" RENAME TO "Cotizacion";
CREATE UNIQUE INDEX "Cotizacion_invitacionId_key" ON "Cotizacion"("invitacionId");
CREATE TABLE "new_Pago" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "ordenId" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "monto" REAL,
    "fecha" DATETIME,
    "vencimiento" DATETIME,
    "nota" TEXT,
    CONSTRAINT "Pago_ordenId_fkey" FOREIGN KEY ("ordenId") REFERENCES "OrdenCompra" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_Pago" ("fecha", "id", "monto", "nota", "ordenId", "tipo") SELECT "fecha", "id", "monto", "nota", "ordenId", "tipo" FROM "Pago";
DROP TABLE "Pago";
ALTER TABLE "new_Pago" RENAME TO "Pago";
CREATE TABLE "new_Propuesta" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "contexto" TEXT NOT NULL,
    "tipo" TEXT NOT NULL DEFAULT 'LISTA_ITEMS',
    "descripcion" TEXT NOT NULL,
    "cambios" TEXT NOT NULL,
    "resultado" TEXT,
    "estado" TEXT NOT NULL DEFAULT 'PENDIENTE',
    "creadoEn" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resueltaEn" DATETIME
);
INSERT INTO "new_Propuesta" ("cambios", "contexto", "creadoEn", "descripcion", "estado", "id", "resueltaEn") SELECT "cambios", "contexto", "creadoEn", "descripcion", "estado", "id", "resueltaEn" FROM "Propuesta";
DROP TABLE "Propuesta";
ALTER TABLE "new_Propuesta" RENAME TO "Propuesta";
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "BitacoraAgente_creadoEn_idx" ON "BitacoraAgente"("creadoEn");


-- La cotización que ya tiene una OC vigente fue la elegida: emitir la OC es la
-- decisión. Se dice de dónde salió el estado.
UPDATE "Cotizacion" SET
  "estado" = 'SELECCIONADA',
  "motivoEstado" = 'Se emitió la OC GESI-OC' || (SELECT MIN(o."numero") FROM "OrdenCompra" o WHERE o."cotizacionId" = "Cotizacion"."id" AND o."anuladaEl" IS NULL),
  "estadoEn" = (SELECT MIN(o."fecha") FROM "OrdenCompra" o WHERE o."cotizacionId" = "Cotizacion"."id" AND o."anuladaEl" IS NULL)
WHERE EXISTS (SELECT 1 FROM "OrdenCompra" o WHERE o."cotizacionId" = "Cotizacion"."id" AND o."anuladaEl" IS NULL);

-- Los pagos que ya existían estaban hechos: vencieron el día que se pagaron.
UPDATE "Pago" SET "vencimiento" = "fecha" WHERE "fecha" IS NOT NULL;
