import type {
    Customer,
    PaymentMethod,
    PaymentMethodOptionsResponse,
} from '@solvimon/solvimon-types';
import type { BaseScreenProps } from '@/public/screens/types';

export interface PaymentMethodsManagementProps extends BaseScreenProps {
    customer: Customer;
    paymentMethods: PaymentMethod[];
    /**
     * The stored methods could not be read, so an empty list says nothing about them. Without this
     * a customer whose methods failed to load sees the screen of one who has none.
     */
    hasPaymentMethodsError?: boolean;
    paymentMethodOptions: PaymentMethodOptionsResponse;
}
