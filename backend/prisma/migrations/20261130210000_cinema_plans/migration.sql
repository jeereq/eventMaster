-- Forfaits Cinéma : 1 salle (150 000 FC / mois) et jusqu'à 3 salles (300 000 FC / mois).
ALTER TYPE "PlanType" ADD VALUE IF NOT EXISTS 'CINEMA_1';
ALTER TYPE "PlanType" ADD VALUE IF NOT EXISTS 'CINEMA_3';
