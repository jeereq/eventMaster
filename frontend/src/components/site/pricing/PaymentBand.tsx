import SiteIcon from '../SiteIcon';

const PAYMENT_METHODS = ['Orange Money', 'M-Pesa', 'Airtel Money', 'Afrimoney', 'Visa', 'Mastercard'];

/** Moyens de paiement acceptés (FlexPay). */
export default function PaymentBand() {
  return (
    <div className="paybar">
      <p className="paybar__title">
        <SiteIcon name="shield-check" />
        <span>
          <strong>Paiement sécurisé via FlexPay</strong>
          Forfait activé tout de suite, en francs congolais ou en dollars.
        </span>
      </p>
      <ul className="paybar__methods">
        {PAYMENT_METHODS.map((m) => (
          <li key={m}>
            <SiteIcon name={m === 'Visa' || m === 'Mastercard' ? 'credit-card' : 'smartphone'} />
            {m}
          </li>
        ))}
      </ul>
    </div>
  );
}
