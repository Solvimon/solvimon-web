import type { RegisteredScreenId, RegisteredComponentId } from './types';
import { getComponentName } from '@/utils/component';

type DefineFn = (tagName?: string) => string;
type DefineLoader = () => Promise<DefineFn>;

/**
 * Each entry is reached through `import()` rather than named at the top of this file.
 *
 * A static import here puts every screen and component in the graph of anything that touches the
 * core, and because each one is referenced from the lookup below, no bundler can prove them
 * unreachable: mounting a single component pulled in all eighteen, Adyen and Stripe included. As
 * loaders they are separate chunks, and a host downloads only what it mounts.
 */
const SCREEN_LOADERS: Record<RegisteredScreenId, DefineLoader> = {
    'customer-overview': () =>
        import('@/public/screens/CustomerOverview/CustomerOverview.entry.ce').then(
            (module) => module.defineSolvimonCustomerOverview,
        ),
    checkout: () =>
        import('@/public/screens/Checkout/Checkout.entry.ce').then(
            (module) => module.defineSolvimonCheckout,
        ),
    'checkout-session': () =>
        import('@/public/screens/CheckoutSession/CheckoutSession.entry.ce').then(
            (module) => module.defineSolvimonCheckoutSession,
        ),
    'subscription-management': () =>
        import('@/public/screens/SubscriptionManagement/SubscriptionManagement.entry.ce').then(
            (module) => module.defineSolvimonSubscriptionManagement,
        ),
    'subscription-details': () =>
        import('@/public/screens/SubscriptionDetails/SubscriptionDetails.entry.ce').then(
            (module) => module.defineSolvimonSubscriptionDetails,
        ),
    'pay-invoice': () =>
        import('@/public/screens/PayInvoice/PayInvoice.entry.ce').then(
            (module) => module.defineSolvimonPayInvoice,
        ),
    'payment-methods-management': () =>
        import('@/public/screens/PaymentMethodsManagement/PaymentMethodsManagement.entry.ce').then(
            (module) => module.defineSolvimonPaymentMethodsManagement,
        ),
};

const COMPONENT_LOADERS: Record<RegisteredComponentId, DefineLoader> = {
    invoice: () =>
        import('@/public/components/Invoice/Invoice.entry.ce').then(
            (module) => module.defineSolvimonInvoice,
        ),
    'invoice-header': () =>
        import('@/public/components/InvoiceHeader/InvoiceHeader.entry.ce').then(
            (module) => module.defineSolvimonInvoiceHeader,
        ),
    'invoice-details': () =>
        import('@/public/components/InvoiceDetails/InvoiceDetails.entry.ce').then(
            (module) => module.defineSolvimonInvoiceDetails,
        ),
    'invoices-list': () =>
        import('@/public/components/InvoicesList/InvoicesList.entry.ce').then(
            (module) => module.defineSolvimonInvoicesList,
        ),
    'payment-history': () =>
        import('@/public/components/PaymentHistory/PaymentHistory.entry.ce').then(
            (module) => module.defineSolvimonPaymentHistory,
        ),
    'subscriptions-list': () =>
        import('@/public/components/SubscriptionsList/SubscriptionsList.entry.ce').then(
            (module) => module.defineSolvimonSubscriptionsList,
        ),
    'subscription-schedules': () =>
        import('@/public/components/SubscriptionSchedules/SubscriptionSchedules.entry.ce').then(
            (module) => module.defineSolvimonSubscriptionSchedules,
        ),
    'customer-payment-methods': () =>
        import('@/public/components/CustomerPaymentMethods/CustomerPaymentMethods.entry.ce').then(
            (module) => module.defineSolvimonCustomerPaymentMethods,
        ),
    'customer-payment-acceptors': () =>
        import('@/public/components/CustomerPaymentAcceptors/CustomerPaymentAcceptors.entry.ce').then(
            (module) => module.defineSolvimonCustomerPaymentAcceptors,
        ),
    'subscription-payment-acceptors': () =>
        import('@/public/components/SubscriptionPaymentAcceptors/SubscriptionPaymentAcceptors.entry.ce').then(
            (module) => module.defineSolvimonSubscriptionPaymentAcceptors,
        ),
    'wallet-balances': () =>
        import('@/public/components/WalletBalances/WalletBalances.entry.ce').then(
            (module) => module.defineSolvimonWalletBalances,
        ),
    'billing-information': () =>
        import('@/public/components/BillingInformation/BillingInformation.entry.ce').then(
            (module) => module.defineSolvimonBillingInformation,
        ),
    'billing-information-form': () =>
        import('@/public/components/BillingInformationForm/BillingInformationForm.entry.ce').then(
            (module) => module.defineSolvimonBillingInformationForm,
        ),
    'payment-method-form': () =>
        import('@/public/components/PaymentMethodForm/PaymentMethodForm.entry.ce').then(
            (module) => module.defineSolvimonPaymentMethodForm,
        ),
    'shipping-address-form': () =>
        import('@/public/components/ShippingAddressForm/ShippingAddressForm.entry.ce').then(
            (module) => module.defineSolvimonShippingAddressForm,
        ),
};

function isRegisteredScreenId(id: string): id is RegisteredScreenId {
    return Object.hasOwn(SCREEN_LOADERS, id);
}

function isRegisteredComponentId(id: string): id is RegisteredComponentId {
    return Object.hasOwn(COMPONENT_LOADERS, id);
}

/**
 * Loads the entry for `viewId`, registers its custom element and resolves to its tag name: the
 * canonical one, or the one a host already registered the element under itself.
 *
 * An unknown id throws synchronously, as it always did — that is a caller's mistake and should
 * surface at the call site rather than inside a rejected promise.
 */
/**
 * The prefix a host gave, as a custom element name begins. `acme` and `acme-` mean the same thing.
 *
 * Checked here rather than left to `customElements.define`, which would refuse it once per mount
 * with a DOMException naming the tag instead of the setting. A prefix of nothing but dashes is the
 * one that matters: it would collapse to the canonical tag the host asked to move away from.
 */
function readTagPrefix(tagPrefix: string | undefined): string | undefined {
    if (tagPrefix === undefined) return undefined;

    const prefix = tagPrefix.replace(/-+$/, '');
    // The same rule a custom element name starts with: a lowercase letter, then no capitals.
    if (!/^[a-z][a-z0-9._]*$/.test(prefix)) {
        throw new Error(
            `Solvimon: tagPrefix "${tagPrefix}" is not the start of a custom element name. ` +
                'It must begin with a lowercase letter and hold no capitals or spaces.',
        );
    }

    return `${prefix}-`;
}

export function ensureCustomElementDefined(
    viewId: string,
    type: 'screen' | 'component',
    tagPrefix?: string,
): Promise<string> {
    const load =
        type === 'screen'
            ? isRegisteredScreenId(viewId) && SCREEN_LOADERS[viewId]
            : isRegisteredComponentId(viewId) && COMPONENT_LOADERS[viewId];

    if (!load) {
        throw new Error(
            `Solvimon: unknown ${type} id "${viewId}". Registered ${type}s: ${Object.keys(
                type === 'screen' ? SCREEN_LOADERS : COMPONENT_LOADERS,
            ).join(', ')}.`,
        );
    }

    const prefix = readTagPrefix(tagPrefix);

    return load().then((define) => define(prefix ? getComponentName(viewId, prefix) : undefined));
}
