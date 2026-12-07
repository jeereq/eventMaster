-- Temps réel des paiements.
-- Chaque changement de statut d'un paiement (billet ou don, forfait, jetons IA, acompte,
-- commission, crédits SMS) est signalé sur le canal `eventmaster_realtime`, que toutes les
-- instances de l'API écoutent (LISTEN). Le signal part de la base : il couvre tous les chemins
-- (callback FlexPay, vérification, webhook Stripe, tâches de fond, admin) sans toucher au code métier.
-- Aucune donnée sensible : type de paiement, identifiant et statut seulement.
-- pg_notify est transactionnel : le signal n'est envoyé qu'une fois le changement validé.

CREATE OR REPLACE FUNCTION em_realtime_payment_notify() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  kind text := TG_ARGV[0];
  rec jsonb := to_jsonb(NEW);
  topics jsonb;
  data jsonb;
  event_tenant text;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.status IS NOT DISTINCT FROM OLD.status THEN
    RETURN NEW;
  END IF;
  -- Une commande créée « en attente » n'intéresse personne ; créée déjà payée (gratuit), si.
  IF TG_OP = 'INSERT' AND NEW.status::text = 'PENDING' THEN
    RETURN NEW;
  END IF;

  BEGIN
    -- Le sujet `staff:payments` alimente le suivi des paiements de l'équipe plateforme.
    topics := jsonb_build_array('payment:' || kind || ':' || NEW.id, 'staff:payments');
    data := jsonb_build_object('kind', kind, 'id', NEW.id, 'status', NEW.status::text);

    IF rec ->> 'userId' IS NOT NULL THEN
      topics := topics || to_jsonb('user:' || (rec ->> 'userId'));
    END IF;
    IF rec ->> 'payerUserId' IS NOT NULL THEN
      topics := topics || to_jsonb('user:' || (rec ->> 'payerUserId'));
    END IF;
    IF rec ->> 'tenantId' IS NOT NULL THEN
      topics := topics || to_jsonb('tenant:' || (rec ->> 'tenantId'));
    END IF;
    IF rec ->> 'vendorTenantId' IS NOT NULL THEN
      topics := topics || to_jsonb('tenant:' || (rec ->> 'vendorTenantId'));
    END IF;
    IF rec ->> 'bookingId' IS NOT NULL THEN
      data := data || jsonb_build_object('bookingId', rec ->> 'bookingId');
    END IF;
    IF rec ->> 'eventId' IS NOT NULL THEN
      data := data || jsonb_build_object('eventId', rec ->> 'eventId');
      topics := topics || to_jsonb('event:' || (rec ->> 'eventId'));
      SELECT "tenantId" INTO event_tenant FROM "Event" WHERE id = rec ->> 'eventId';
      IF event_tenant IS NOT NULL THEN
        topics := topics || to_jsonb('tenant:' || event_tenant);
      END IF;
    END IF;

    PERFORM pg_notify(
      'eventmaster_realtime',
      jsonb_build_object(
        'o', 'db',
        'topics', topics,
        'message', jsonb_build_object('type', 'payment.changed', 'data', data)
      )::text
    );
  EXCEPTION WHEN OTHERS THEN
    -- Le temps réel ne doit jamais faire échouer un paiement.
    RAISE WARNING 'em_realtime_payment_notify: %', SQLERRM;
  END;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS "TicketOrder_realtime" ON "TicketOrder";
CREATE TRIGGER "TicketOrder_realtime" AFTER INSERT OR UPDATE OF status ON "TicketOrder"
  FOR EACH ROW EXECUTE FUNCTION em_realtime_payment_notify('ticket');

DROP TRIGGER IF EXISTS "SubscriptionRequest_realtime" ON "SubscriptionRequest";
CREATE TRIGGER "SubscriptionRequest_realtime" AFTER INSERT OR UPDATE OF status ON "SubscriptionRequest"
  FOR EACH ROW EXECUTE FUNCTION em_realtime_payment_notify('subscription');

DROP TRIGGER IF EXISTS "AiTokenOrder_realtime" ON "AiTokenOrder";
CREATE TRIGGER "AiTokenOrder_realtime" AFTER INSERT OR UPDATE OF status ON "AiTokenOrder"
  FOR EACH ROW EXECUTE FUNCTION em_realtime_payment_notify('ai_tokens');

DROP TRIGGER IF EXISTS "MarketplaceDepositPayment_realtime" ON "MarketplaceDepositPayment";
CREATE TRIGGER "MarketplaceDepositPayment_realtime" AFTER INSERT OR UPDATE OF status ON "MarketplaceDepositPayment"
  FOR EACH ROW EXECUTE FUNCTION em_realtime_payment_notify('deposit');

DROP TRIGGER IF EXISTS "MarketplaceCommissionPayment_realtime" ON "MarketplaceCommissionPayment";
CREATE TRIGGER "MarketplaceCommissionPayment_realtime" AFTER INSERT OR UPDATE OF status ON "MarketplaceCommissionPayment"
  FOR EACH ROW EXECUTE FUNCTION em_realtime_payment_notify('commission');

DROP TRIGGER IF EXISTS "SmsCreditOrder_realtime" ON "SmsCreditOrder";
CREATE TRIGGER "SmsCreditOrder_realtime" AFTER INSERT OR UPDATE OF status ON "SmsCreditOrder"
  FOR EACH ROW EXECUTE FUNCTION em_realtime_payment_notify('sms');
