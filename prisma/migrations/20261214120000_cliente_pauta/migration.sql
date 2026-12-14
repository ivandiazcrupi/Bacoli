-- Cliente que llegó por publicidad (pauta). Solo agrega una columna; los clientes existentes quedan "sin pauta".
ALTER TABLE "Cliente" ADD COLUMN "pauta" BOOLEAN NOT NULL DEFAULT false;
