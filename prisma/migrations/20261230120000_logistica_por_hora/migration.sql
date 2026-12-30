-- Vehículos que cobran por día o por hora; horas estimadas de cada vuelta (solo agrega columnas).
ALTER TABLE "Vehiculo" ADD COLUMN "tipoCobro" TEXT NOT NULL DEFAULT 'DIA';
ALTER TABLE "Salida" ADD COLUMN "horas" DECIMAL(5,2);
