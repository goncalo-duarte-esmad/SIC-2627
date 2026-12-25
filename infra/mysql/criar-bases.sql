-- Uma base de dados e um utilizador por serviço: nenhum consegue ler os dados de outro.
-- Troca as passwords antes de correr e usa as mesmas nos ficheiros .env.
CREATE DATABASE IF NOT EXISTS spotlight_auth CHARACTER SET utf8mb4;
CREATE DATABASE IF NOT EXISTS spotlight_spots CHARACTER SET utf8mb4;
CREATE DATABASE IF NOT EXISTS spotlight_bookings CHARACTER SET utf8mb4;
CREATE DATABASE IF NOT EXISTS spotlight_inspections CHARACTER SET utf8mb4;

CREATE USER IF NOT EXISTS 'spotlight_auth'@'localhost' IDENTIFIED BY 'muda-me';
CREATE USER IF NOT EXISTS 'spotlight_spots'@'localhost' IDENTIFIED BY 'muda-me';
CREATE USER IF NOT EXISTS 'spotlight_bookings'@'localhost' IDENTIFIED BY 'muda-me';
CREATE USER IF NOT EXISTS 'spotlight_inspections'@'localhost' IDENTIFIED BY 'muda-me';

GRANT ALL PRIVILEGES ON spotlight_auth.* TO 'spotlight_auth'@'localhost';
GRANT ALL PRIVILEGES ON spotlight_spots.* TO 'spotlight_spots'@'localhost';
GRANT ALL PRIVILEGES ON spotlight_bookings.* TO 'spotlight_bookings'@'localhost';
GRANT ALL PRIVILEGES ON spotlight_inspections.* TO 'spotlight_inspections'@'localhost';
