import type {
    Customer,
    CustomerWalletBalanceItem,
    PaymentMethod,
    PricingPlanSchedule,
    PricingPlanScheduleWithPlanData,
    PricingPlanSubscriptionExpanded,
} from '@solvimon/solvimon-types';
import type { ChargeOnDemandItem } from '@solvimon/solvimon-ui';
import type { SubscriptionDetailsConfiguration } from './SubscriptionDetails.configuration.types';
import type { BaseScreenProps } from '@/public/screens/types';

export interface SubscriptionDetailsProps extends BaseScreenProps {
    subscription?: PricingPlanSubscriptionExpanded;
    schedulesData?: PricingPlanScheduleWithPlanData[];
    customer?: Customer;
    paymentMethods?: PaymentMethod[];
    /** The stored methods could not be read, so the method this subscription names may be missing. */
    hasPaymentMethodsError?: boolean;
    walletBalances?: CustomerWalletBalanceItem[];
    onDemandItems?: ChargeOnDemandItem[];
    onDemandScheduleId?: PricingPlanSchedule['id'];
    hasWalletBalancesError?: boolean;
    avatar?: string;
    showViewInvoiceButton?: boolean;
    paymentAcceptors?: SubscriptionDetailsConfiguration['paymentAcceptors'];
}

export interface SubscriptionDetailsEmits {
    (e: 'top-up-charged'): void;
    (e: 'auto-top-up-saved'): void;
    (e: 'auto-top-up-cancelled'): void;
    (e: 'payment-method-stored'): void;
    (e: 'subscription-changed'): void;
}
