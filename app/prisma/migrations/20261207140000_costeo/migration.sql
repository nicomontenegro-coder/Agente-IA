-- CreateTable
CREATE TABLE "Costeo" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "numero" INTEGER NOT NULL,
    "nombre" TEXT NOT NULL,
    "cotizacionId" TEXT,
    "fecha" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "tipoCambio" REAL,
    "contenedores" INTEGER NOT NULL DEFAULT 0,
    "viaZonaFranca" BOOLEAN NOT NULL DEFAULT false,
    "incertidumbrePrecio" REAL NOT NULL DEFAULT 0,
    "incertidumbreCostos" REAL NOT NULL DEFAULT 0,
    "notas" TEXT,
    "creadoEn" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizadoEn" DATETIME NOT NULL,
    CONSTRAINT "Costeo_cotizacionId_fkey" FOREIGN KEY ("cotizacionId") REFERENCES "Cotizacion" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "CosteoItem" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "costeoId" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "cantidad" REAL NOT NULL,
    "unidad" TEXT,
    "precioUnitario" REAL NOT NULL,
    "moneda" TEXT NOT NULL DEFAULT 'USD',
    "incoterm" TEXT NOT NULL DEFAULT 'FOB',
    "arancel" REAL NOT NULL DEFAULT 0.06,
    "posicion" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "CosteoItem_costeoId_fkey" FOREIGN KEY ("costeoId") REFERENCES "Costeo" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "CosteoCosto" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "costeoId" TEXT NOT NULL,
    "etapa" TEXT NOT NULL,
    "descripcion" TEXT NOT NULL,
    "base" TEXT NOT NULL DEFAULT 'MONTO',
    "monto" REAL NOT NULL,
    "moneda" TEXT NOT NULL DEFAULT 'USD',
    "porContenedor" BOOLEAN NOT NULL DEFAULT false,
    "posicion" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "CosteoCosto_costeoId_fkey" FOREIGN KEY ("costeoId") REFERENCES "Costeo" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- Las ofertas que ya existen pasan su costeo simple (FOB + costo por
-- contenedor) a un costeo propio, con arancel 0 para que el landed no cambie.
INSERT INTO "Costeo" ("id", "numero", "nombre", "cotizacionId", "fecha", "tipoCambio", "contenedores", "actualizadoEn")
SELECT 'c' || "id", ROW_NUMBER() OVER (ORDER BY "numero"), "titulo", "cotizacionId", "fecha", "tipoCambio", "contenedores", CURRENT_TIMESTAMP
FROM "Oferta" WHERE "fobUsd" IS NOT NULL;
INSERT INTO "CosteoItem" ("id", "costeoId", "nombre", "cantidad", "unidad", "precioUnitario", "moneda", "incoterm", "arancel")
SELECT 'i' || "id", 'c' || "id", "titulo", 1, 'conjunto', "fobUsd", 'USD', 'FOB', 0
FROM "Oferta" WHERE "fobUsd" IS NOT NULL;
INSERT INTO "CosteoCosto" ("id", "costeoId", "etapa", "descripcion", "base", "monto", "moneda", "porContenedor")
SELECT 'k' || "id", 'c' || "id", 'FLETE', 'Flete e internación', 'MONTO', "costoPorContenedor", 'USD', true
FROM "Oferta" WHERE "fobUsd" IS NOT NULL AND "contenedores" > 0 AND "costoPorContenedor" IS NOT NULL;
INSERT OR REPLACE INTO "Correlativo" ("tipo", "ultimo") SELECT 'costeo', MAX("numero") FROM "Costeo" HAVING MAX("numero") IS NOT NULL;

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Oferta" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "numero" INTEGER NOT NULL,
    "clienteId" TEXT NOT NULL,
    "costeoId" TEXT,
    "titulo" TEXT NOT NULL,
    "descripcion" TEXT,
    "lugarEntrega" TEXT,
    "medida" REAL,
    "unidadMedida" TEXT,
    "alcance" TEXT,
    "estado" TEXT NOT NULL DEFAULT 'BORRADOR',
    "fecha" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "validezDias" INTEGER NOT NULL,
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
    CONSTRAINT "Oferta_costeoId_fkey" FOREIGN KEY ("costeoId") REFERENCES "Costeo" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Oferta" ("costeoId", "actualizadoEn", "ajusteCambioPct", "alcance", "cierre", "clienteId", "condiciones", "creadoEn", "descripcion", "enviadaEl", "estado", "fecha", "formaPago", "id", "lugarEntrega", "margenPct", "medida", "noIncluye", "nota", "numero", "plazo", "titulo", "unidadMedida", "validezDias") SELECT CASE WHEN "fobUsd" IS NOT NULL THEN 'c' || "id" END, "actualizadoEn", "ajusteCambioPct", "alcance", "cierre", "clienteId", "condiciones", "creadoEn", "descripcion", "enviadaEl", "estado", "fecha", "formaPago", "id", "lugarEntrega", "margenPct", "medida", "noIncluye", "nota", "numero", "plazo", "titulo", "unidadMedida", "validezDias" FROM "Oferta";
DROP TABLE "Oferta";
ALTER TABLE "new_Oferta" RENAME TO "Oferta";
CREATE UNIQUE INDEX "Oferta_numero_key" ON "Oferta"("numero");
CREATE INDEX "Oferta_clienteId_idx" ON "Oferta"("clienteId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE UNIQUE INDEX "Costeo_numero_key" ON "Costeo"("numero");

