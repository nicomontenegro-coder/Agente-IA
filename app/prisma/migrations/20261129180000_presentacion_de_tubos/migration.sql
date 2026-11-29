-- La unidad de venta pasa de la lista de venta al producto: un tubo viene en
-- tira o en rollo, y eso no cambia de una lista a otra.
UPDATE "ClaseAtributo" SET "nombre" = 'Largo de tira o rollo' WHERE "id" = 'at-tubo-largo';
UPDATE "ClaseAtributo" SET "posicion" = 7 WHERE "id" = 'at-tubo-largo';
INSERT INTO "ClaseAtributo" ("id", "claseId", "posicion", "clave", "nombre", "tipo", "unidad", "opciones", "soloSi", "obligatorio")
SELECT 'at-tubo-presentacion', 'clase-tubo', 6, 'presentacion', 'Presentación', 'OPCION', NULL, 'tira,rollo', NULL, 0
WHERE EXISTS (SELECT 1 FROM "Clase" WHERE "id" = 'clase-tubo');

-- Los tubos PPR ya creados vienen en tira de 4 m (DIN 8077, formato del mercado chileno).
UPDATE "Producto" SET "atributos" = json_set("atributos", '$.presentacion', 'tira', '$.largo', 4)
WHERE "claseId" = 'clase-tubo' AND json_valid("atributos") AND json_extract("atributos", '$.material') = 'PPR'
  AND json_extract("atributos", '$.presentacion') IS NULL;

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_ListaVentaClase" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "listaVentaId" TEXT NOT NULL,
    "claseId" TEXT NOT NULL,
    "margenPct" REAL,
    CONSTRAINT "ListaVentaClase_listaVentaId_fkey" FOREIGN KEY ("listaVentaId") REFERENCES "ListaVenta" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ListaVentaClase_claseId_fkey" FOREIGN KEY ("claseId") REFERENCES "Clase" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_ListaVentaClase" ("claseId", "id", "listaVentaId", "margenPct") SELECT "claseId", "id", "listaVentaId", "margenPct" FROM "ListaVentaClase";
DROP TABLE "ListaVentaClase";
ALTER TABLE "new_ListaVentaClase" RENAME TO "ListaVentaClase";
CREATE UNIQUE INDEX "ListaVentaClase_listaVentaId_claseId_key" ON "ListaVentaClase"("listaVentaId", "claseId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

