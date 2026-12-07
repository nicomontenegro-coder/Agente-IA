-- CreateTable
CREATE TABLE "Oferta" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "numero" INTEGER NOT NULL,
    "clienteId" TEXT NOT NULL,
    "cotizacionId" TEXT,
    "titulo" TEXT NOT NULL,
    "descripcion" TEXT,
    "lugarEntrega" TEXT,
    "medida" REAL,
    "unidadMedida" TEXT,
    "alcance" TEXT,
    "estado" TEXT NOT NULL DEFAULT 'BORRADOR',
    "fecha" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "validezDias" INTEGER NOT NULL,
    "fobUsd" REAL,
    "contenedores" INTEGER NOT NULL DEFAULT 0,
    "costoPorContenedor" REAL,
    "tipoCambio" REAL,
    "margenPct" REAL,
    "ajusteCambioPct" REAL,
    "formaPago" TEXT,
    "plazo" TEXT,
    "condiciones" TEXT,
    "noIncluye" TEXT,
    "cierre" TEXT,
    "nota" TEXT,
    "enviadaEl" DATETIME,
    "creadoEn" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizadoEn" DATETIME NOT NULL,
    CONSTRAINT "Oferta_clienteId_fkey" FOREIGN KEY ("clienteId") REFERENCES "Cliente" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Oferta_cotizacionId_fkey" FOREIGN KEY ("cotizacionId") REFERENCES "Cotizacion" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "OfertaLinea" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "ofertaId" TEXT NOT NULL,
    "grupo" TEXT,
    "descripcion" TEXT NOT NULL,
    "especificacion" TEXT,
    "cantidad" REAL,
    "unidad" TEXT,
    "posicion" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "OfertaLinea_ofertaId_fkey" FOREIGN KEY ("ofertaId") REFERENCES "Oferta" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "Oferta_numero_key" ON "Oferta"("numero");

-- CreateIndex
CREATE INDEX "Oferta_clienteId_idx" ON "Oferta"("clienteId");

