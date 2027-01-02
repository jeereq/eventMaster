import PaymentLogo, { type PaymentLogoId } from '@/components/PaymentLogo';
import SiteIcon from '../SiteIcon';

const PAYMENT_METHODS: PaymentLogoId[] = ['orange', 'mpesa', 'airtel', 'afrimoney', 'visa', 'mastercard'];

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
        {PAYMENT_METHODS.map((id) => (
          <li key={id}>
            <PaymentLogo id={id} />
          </li>
        ))}
      </ul>
    </div>
  );
}
