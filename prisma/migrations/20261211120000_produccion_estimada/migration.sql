-- Tabla nueva: producción estimada por día (no cambia ni borra nada existente).
CREATE TABLE "ProduccionEstimada" (
    "fecha" DATE NOT NULL,
    "unidades" INTEGER NOT NULL,
    "editadoPor" TEXT NOT NULL,
    "editadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ProduccionEstimada_pkey" PRIMARY KEY ("fecha")
);
