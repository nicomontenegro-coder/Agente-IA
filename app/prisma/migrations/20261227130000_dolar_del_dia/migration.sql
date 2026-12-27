-- AlterTable
ALTER TABLE "Costeo" ADD COLUMN "tipoCambioFecha" DATETIME;
ALTER TABLE "Costeo" ADD COLUMN "tipoCambioFuente" TEXT;

-- CreateTable
CREATE TABLE "TipoCambio" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "fecha" DATETIME NOT NULL,
    "moneda" TEXT NOT NULL DEFAULT 'USD',
    "valor" REAL NOT NULL,
    "fuente" TEXT NOT NULL,
    "creadoEn" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateIndex
CREATE UNIQUE INDEX "TipoCambio_moneda_fecha_key" ON "TipoCambio"("moneda", "fecha");


-- Los costeos que ya tenían dólar lo escribió alguien a mano el día del costeo:
-- se dice así, en vez de dejarlos sin origen.
UPDATE "Costeo" SET "tipoCambioFecha" = "fecha", "tipoCambioFuente" = 'Escrito a mano' WHERE "tipoCambio" IS NOT NULL;
