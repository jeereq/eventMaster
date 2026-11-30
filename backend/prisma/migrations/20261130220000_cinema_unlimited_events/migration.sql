-- Forfaits Cinéma : événements illimités (9999 = illimité), y compris si les forfaits ont déjà été créés en base.
UPDATE "SubscriptionPlan" SET "maxEvents" = 9999 WHERE "id" IN ('CINEMA_1', 'CINEMA_3');
