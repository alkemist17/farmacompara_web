-- Marca del último cambio de contraseña. El callback jwt de Auth.js la compara con
-- la que guardó el token al iniciar sesión: si no coinciden, la sesión se invalida.
-- Columna nula y sin valor por defecto: no reescribe la tabla y no afecta a las sesiones actuales.
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "passwordChangedAt" TIMESTAMP(3);

-- Desde esta versión los tokens de verificación y de restablecimiento se guardan
-- como SHA-256. Los pendientes (en claro) ya no se pueden validar: se borran.
-- Quien tenga un enlace pendiente debe pedir uno nuevo (la página lo ofrece).
DELETE FROM "PasswordResetToken";
DELETE FROM "EmailVerificationToken";
