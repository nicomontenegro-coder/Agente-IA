-- La lista de venta pasa a fijar margen y unidad de venta por clase (Tubo, Fitting), con
-- excepciones por atributo. Lo ya escrito por familia del proveedor se traspasa.


-- CreateTable
CREATE TABLE "ListaVentaClase" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "listaVentaId" TEXT NOT NULL,
    "claseId" TEXT NOT NULL,
    "margenPct" REAL,
    "unidadVenta" TEXT,
    "contenido" REAL,
    CONSTRAINT "ListaVentaClase_listaVentaId_fkey" FOREIGN KEY ("listaVentaId") REFERENCES "ListaVenta" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ListaVentaClase_claseId_fkey" FOREIGN KEY ("claseId") REFERENCES "Clase" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ListaVentaExcepcion" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "listaVentaId" TEXT NOT NULL,
    "claseId" TEXT NOT NULL,
    "posicion" INTEGER NOT NULL,
    "atributo" TEXT NOT NULL,
    "valor" TEXT NOT NULL,
    "margenPct" REAL NOT NULL,
    CONSTRAINT "ListaVentaExcepcion_listaVentaId_fkey" FOREIGN KEY ("listaVentaId") REFERENCES "ListaVenta" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ListaVentaExcepcion_claseId_fkey" FOREIGN KEY ("claseId") REFERENCES "Clase" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "ListaVentaClase_listaVentaId_claseId_key" ON "ListaVentaClase"("listaVentaId", "claseId");


-- Tubería PPR → clase Tubo; Fittings PPR → clase Fitting (margen, unidad de venta y contenido).
INSERT INTO "ListaVentaClase" ("id", "listaVentaId", "claseId", "margenPct", "unidadVenta", "contenido")
  SELECT 'lvc-' || lower(hex(randomblob(8))), f."listaVentaId", 'clase-tubo', f."margenPct", f."unidadVenta", f."contenido"
  FROM "ListaVentaFamilia" f
  WHERE f."id" = (SELECT g."id" FROM "ListaVentaFamilia" g WHERE g."listaVentaId" = f."listaVentaId" AND g."familia" LIKE '%Tuber%PPR%' AND g."margenPct" IS NOT NULL ORDER BY g."rowid" LIMIT 1);
INSERT INTO "ListaVentaClase" ("id", "listaVentaId", "claseId", "margenPct", "unidadVenta", "contenido")
  SELECT 'lvc-' || lower(hex(randomblob(8))), f."listaVentaId", 'clase-fitting', f."margenPct", f."unidadVenta", f."contenido"
  FROM "ListaVentaFamilia" f
  WHERE f."id" = (SELECT g."id" FROM "ListaVentaFamilia" g WHERE g."listaVentaId" = f."listaVentaId" AND g."familia" LIKE 'Fittings PPR%' AND g."margenPct" IS NOT NULL ORDER BY g."rowid" LIMIT 1);
-- Fittings metálicos con otro margen: excepción para los insertos de bronce e inox.
INSERT INTO "ListaVentaExcepcion" ("id", "listaVentaId", "claseId", "posicion", "atributo", "valor", "margenPct")
  SELECT 'lve-' || lower(hex(randomblob(8))), m."listaVentaId", 'clase-fitting', v.p, 'inserto', v.valor, m."margenPct"
  FROM "ListaVentaFamilia" m
  JOIN (SELECT 0 AS p, 'bronce' AS valor UNION ALL SELECT 1, 'acero inoxidable') v
  WHERE m."familia" LIKE '%metálic%' AND m."margenPct" IS NOT NULL
    AND m."margenPct" IS NOT (SELECT c."margenPct" FROM "ListaVentaClase" c WHERE c."listaVentaId" = m."listaVentaId" AND c."claseId" = 'clase-fitting');
