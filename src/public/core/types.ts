import type { SolvimonEventListeners } from './events.types';
import type { PortalToken } from '@/types/portalToken';
import type { SolvimonBranding } from '@/types/branding';
import type { Environment } from '@/public/types';
import type { IntlMessages } from '@/public/types';
import type { LogLevel, LogSink } from '@/components/providers/LoggerProvider/LoggerProvider.types';
import type { ExperimentalFeature } from '@/components/providers/ExperimentalFeatureProvider/ExperimentalFeatureProvider.lib';
import type { SolvimonBillingInformationEntryProps } from '@/public/components/BillingInformation/BillingInformation.entry.types';
import type { SolvimonBillingInformationFormEntryProps } from '@/public/components/BillingInformationForm/BillingInformationForm.entry.types';
import type { SolvimonCustomerPaymentMethodsEntryProps } from '@/public/components/CustomerPaymentMethods/CustomerPaymentMethods.entry.types';
import type { SolvimonCustomerPaymentAcceptorsEntryProps } from '@/public/components/CustomerPaymentAcceptors/CustomerPaymentAcceptors.entry.types';
import type { SolvimonSubscriptionPaymentAcceptorsEntryProps } from '@/public/components/SubscriptionPaymentAcceptors/SubscriptionPaymentAcceptors.entry.types';
import type { SolvimonInvoiceEntryProps } from '@/public/components/Invoice/Invoice.entry.types';
import type { SolvimonInvoiceHeaderEntryProps } from '@/public/components/InvoiceHeader/InvoiceHeader.entry.types';
import type { SolvimonInvoiceDetailsEntryProps } from '@/public/components/InvoiceDetails/InvoiceDetails.entry.types';
import type { SolvimonInvoicesListEntryProps } from '@/public/components/InvoicesList/InvoicesList.entry.types';
import type { SolvimonPaymentMethodFormEntryProps } from '@/public/components/PaymentMethodForm/PaymentMethodForm.entry.types';
import type { SolvimonShippingAddressFormEntryProps } from '@/public/components/ShippingAddressForm/ShippingAddressForm.entry.types';
import type { SolvimonPaymentHistoryEntryProps } from '@/public/components/PaymentHistory/PaymentHistory.entry.types';
import type { SolvimonSubscriptionSchedulesEntryProps } from '@/public/components/SubscriptionSchedules/SubscriptionSchedules.entry.types';
import type { SolvimonSubscriptionsListEntryProps } from '@/public/components/SubscriptionsList/SubscriptionsList.entry.types';
import type { SolvimonWalletBalancesEntryProps } from '@/public/components/WalletBalances/WalletBalances.entry.types';
import type { SolvimonCheckoutEntryProps } from '@/public/screens/Checkout/Checkout.entry.types';
import type { SolvimonCheckoutSessionEntryProps } from '@/public/screens/CheckoutSession/CheckoutSession.entry.types';
import type { ServiceApiUrls } from '@/config/types';
import type { SolvimonCustomerOverviewEntryProps } from '@/public/screens/CustomerOverview/CustomerOverview.entry.types';
import type { SolvimonSubscriptionManagementEntryProps } from '@/public/screens/SubscriptionManagement/SubscriptionManagement.entry.types';
import type { SolvimonPayInvoiceEntryProps } from '@/public/screens/PayInvoice/PayInvoice.entry.types';
import type { SolvimonSubscriptionDetailsEntryProps } from '@/public/screens/SubscriptionDetails/SubscriptionDetails.entry.types';
import type { SolvimonPaymentMethodsManagementEntryProps } from '@/public/screens/PaymentMethodsManagement/PaymentMethodsManagement.entry.types';

/**
 * Shared configuration passed to all mounted Solvimon components and screens.
 * Extends the base entry props (environment, locale, branding, etc.).
 */
export interface SharedSolvimonMountConfig {
    /** The Solvimon environment the portal object belongs to. An element without one renders nothing. */
    environment: Environment;
    /**
     * Registers this SDK's custom elements under `<prefix>-<id>` instead of `solvimon-<id>`, for a
     * page that has to carry two SDK bundles — two versions, or a host embedding a page that embeds
     * the SDK. Without it the second bundle finds the first one's tags taken and refuses to mount
     * rather than render the wrong element.
     */
    tagPrefix?: string;
    /**
     * Base URLs for the Solvimon services this element calls, each replacing the one its
     * `environment` would use. For a host that routes SDK traffic itself — through a proxy, or to
     * an environment of its own — rather than by replacing `window.fetch` for the whole page. It
     * applies to this element alone, and a service left out keeps the environment's own URL.
     */
    apiUrls?: Partial<ServiceApiUrls>;
    /**
     * Where a payment gateway sends the customer back to, in place of the page the element is on.
     * The SDK adds its own query parameters to it, and takes them off the address again once it has
     * read them. Leave it out and the element returns to the page it is on.
     */
    returnUrl?: string;
    /**
     * Stops a form with no country set from looking the customer's up, which calls `api.country.is`
     * — the one request the SDK makes to a host other than Solvimon. The customer then picks a
     * country themselves.
     *
     * Phrased as the thing being switched off because an element takes it as an attribute too, and
     * an absent boolean attribute is `false`: a flag that had to be set to keep today's behaviour
     * would quietly change it for every host that never named it.
     * @default false
     */
    disableCountryLookup?: boolean;
    locale?: string;
    dateLocale?: string;
    messages?: IntlMessages;
    experimentalFeatures?: ExperimentalFeature[];
    logLevel?: LogLevel;
    onLog?: LogSink;
    branding?: SolvimonBranding;
    cssOverrides?: string | string[];
}

export type SolvimonMountConfig = SharedSolvimonMountConfig;

/**
 * How a mount ended. `attached` says the element is in the container, not that it has its data —
 * a screen still loading is attached; its `solvimon-ready` event is what says the data is there.
 */
export type SolvimonMountResult =
    | { status: 'attached'; element: HTMLElement }
    | {
          status: 'failed';
          error: unknown;
          /**
           * Mounts the same thing again into the same container: the retry to offer a customer.
           * The same instance however often it is called, so a button pressed twice does not put
           * two elements in the container. It throws where `createScreen` would — a container
           * named by a selector that has since left the page.
           */
          retry: () => SolvimonMountInstance;
      }
    | { status: 'cancelled' };

/**
 * What `createScreen` and `createComponent` return: the mounted element, to act on later. An object
 * rather than a function, so it can gain members without breaking a host.
 */
export interface SolvimonMountInstance {
    /**
     * Removes the element from the container. Called before the element has loaded, it cancels
     * the mount instead. It does not use `this`, so it can be destructured.
     */
    unmount: () => void;
    /**
     * Settles once the element is attached, its entry failed to load, or the mount was cancelled.
     * It never rejects — a throw while the element is built is handed back as `failed` too — so a
     * host that does not care can leave it alone.
     */
    mounted: Promise<SolvimonMountResult>;
}

interface RegisteredComponentEntryPropsById {
    invoice: SolvimonInvoiceEntryProps;
    'invoice-header': SolvimonInvoiceHeaderEntryProps;
    'invoice-details': SolvimonInvoiceDetailsEntryProps;
    'invoices-list': SolvimonInvoicesListEntryProps;
    'payment-history': SolvimonPaymentHistoryEntryProps;
    'subscription-schedules': SolvimonSubscriptionSchedulesEntryProps;
    'subscriptions-list': SolvimonSubscriptionsListEntryProps;
    'customer-payment-methods': SolvimonCustomerPaymentMethodsEntryProps;
    'customer-payment-acceptors': SolvimonCustomerPaymentAcceptorsEntryProps;
    'subscription-payment-acceptors': SolvimonSubscriptionPaymentAcceptorsEntryProps;
    'wallet-balances': SolvimonWalletBalancesEntryProps;
    'billing-information': SolvimonBillingInformationEntryProps;
    'billing-information-form': SolvimonBillingInformationFormEntryProps;
    'payment-method-form': SolvimonPaymentMethodFormEntryProps;
    'shipping-address-form': SolvimonShippingAddressFormEntryProps;
}

interface RegisteredScreenEntryPropsById {
    checkout: SolvimonCheckoutEntryProps;
    'checkout-session': SolvimonCheckoutSessionEntryProps;
    'customer-overview': SolvimonCustomerOverviewEntryProps;
    'subscription-management': SolvimonSubscriptionManagementEntryProps;
    'subscription-details': SolvimonSubscriptionDetailsEntryProps;
    'pay-invoice': SolvimonPayInvoiceEntryProps;
    'payment-methods-management': SolvimonPaymentMethodsManagementEntryProps;
}

/**
 * Registered screen ids that can be used with createScreen.
 */
export type RegisteredScreenId = keyof RegisteredScreenEntryPropsById;

/**
 * Registered component ids that can be used with createComponent.
 */
export type RegisteredComponentId = keyof RegisteredComponentEntryPropsById;

type InferConfiguration<TProps> = TProps extends { configuration: infer TConfiguration }
    ? TConfiguration
    : TProps extends { configuration?: infer TConfiguration }
      ? TConfiguration | undefined
      : undefined;

type InferPortalObject<TProps> = TProps extends { portalObject: infer TPortalObject }
    ? TPortalObject
    : TProps extends { portalObject?: infer TPortalObject }
      ? TPortalObject | undefined
      : undefined;

export type ComponentConfigurationById = {
    [TId in RegisteredComponentId]: InferConfiguration<RegisteredComponentEntryPropsById[TId]>;
};

export type ScreenConfigurationById = {
    [TId in RegisteredScreenId]: InferConfiguration<RegisteredScreenEntryPropsById[TId]>;
};

type ConfigurationProp<TConfiguration> = [TConfiguration] extends [undefined]
    ? { configuration?: undefined }
    : undefined extends TConfiguration
      ? { configuration?: Exclude<TConfiguration, undefined> }
      : { configuration: TConfiguration };

/**
 * `portalObject` is spelled out here rather than derived through a conditional type, because every
 * entry requires it and a conditional would take the whole mount configuration down with it when
 * the portal type cannot be resolved. Consumers hit exactly that: the portal types come from
 * `@solvimon/solvimon-types`, which lives in a registry they cannot install from, and a conditional
 * over the resulting `any` collapses to `any` — which would take `configuration` unchecked with it.
 * As a property type it only makes `portalObject` itself unchecked.
 */
export type ComponentMountConfiguration<TId extends RegisteredComponentId> = {
    container: Element | string;
    portalObject: InferPortalObject<RegisteredComponentEntryPropsById[TId]>;
    /** See `portalToken` on the element: the response of an exchange of the handle, as it is. */
    portalToken?: PortalToken;
    /** Listeners for the element's events, added before it is in the page. */
    on?: SolvimonEventListeners;
} & ConfigurationProp<ComponentConfigurationById[TId]>;

export type ScreenMountConfiguration<TId extends RegisteredScreenId> = {
    container: Element | string;
    portalObject: InferPortalObject<RegisteredScreenEntryPropsById[TId]>;
    /** See `portalToken` on the element: the response of an exchange of the handle, as it is. */
    portalToken?: PortalToken;
    /** Listeners for the element's events, added before it is in the page. */
    on?: SolvimonEventListeners;
} & ConfigurationProp<ScreenConfigurationById[TId]>;

export interface CoreConfiguration<TConfig extends SolvimonMountConfig = SolvimonMountConfig> {
    config: TConfig;
    createComponent: <TId extends RegisteredComponentId>(
        id: TId,
        configuration: ComponentMountConfiguration<TId>,
    ) => SolvimonMountInstance;
    createScreen: <TId extends RegisteredScreenId>(
        id: TId,
        configuration: ScreenMountConfiguration<TId>,
    ) => SolvimonMountInstance;
}
