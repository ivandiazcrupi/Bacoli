-- % de comisión propio de cada cliente (vacío = el del vendedor). Solo agrega una columna.
ALTER TABLE "Cliente" ADD COLUMN "comisionVendedorPct" DECIMAL(5,2);
