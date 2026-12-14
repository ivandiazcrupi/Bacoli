-- Costo de logística distinto según el día de la semana (ej. un vehículo que los miércoles y jueves cuesta más). Solo agrega una columna.
ALTER TABLE "Vehiculo" ADD COLUMN "costosPorDia" JSONB;
