-- 1. Agregar las nuevas columnas a la tabla de smartcard_cajas
ALTER TABLE public.smartcard_cajas 
ADD COLUMN IF NOT EXISTS lote VARCHAR(255),
ADD COLUMN IF NOT EXISTS material VARCHAR(255),
ADD COLUMN IF NOT EXISTS valorado BOOLEAN DEFAULT false,
ADD COLUMN IF NOT EXISTS consecutivo INTEGER;

-- 2. Asignar un valor inicial a los registros existentes para mantener la coherencia
-- Opcional: enumerar las cajas existentes basadas en la fecha de creación
WITH numbered_cajas AS (
    SELECT id, ROW_NUMBER() OVER(ORDER BY created_at ASC) as row_num
    FROM public.smartcard_cajas
    WHERE consecutivo IS NULL
)
UPDATE public.smartcard_cajas
SET consecutivo = numbered_cajas.row_num
FROM numbered_cajas
WHERE smartcard_cajas.id = numbered_cajas.id;

-- 3. Crear una secuencia si se prefiere usarla para los consecutivos (opcional pero muy robusto para inserciones concurrentes)
CREATE SEQUENCE IF NOT EXISTS smartcard_caja_seq START 1;

-- Ajustar la secuencia al valor máximo actual
SELECT setval('smartcard_caja_seq', COALESCE((SELECT MAX(consecutivo) FROM public.smartcard_cajas), 1), true);
