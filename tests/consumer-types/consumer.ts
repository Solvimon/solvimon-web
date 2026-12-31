import { createSolvimonCore, getRegisteredComponentIds } from '@solvimon/solvimon-web/core';
import type {
    ActionRequestDetail,
    ActionRequestDetailPayInvoice,
    Amount,
    ComponentConfigurationById,
    CountryCode,
    CustomerPortalUrl,
    Environment,
    IntlMessages,
    LogEntry,
    InvoicePortalUrl,
    PayInvoicePortalUrl,
    PaymentAcceptorAssignment,
    PlatformBranding,
    SolvimonBranding,
    SolvimonErrorEvent,
    PortalUrl,
    ExperimentalFeature,
    ScreenConfigurationById,
} from '@solvimon/solvimon-web/core';
import { defineSolvimonInvoicesList } from '@solvimon/solvimon-web/components/invoices-list';
import { defineSolvimonInvoiceHeader } from '@solvimon/solvimon-web/components/invoice-header';
import { defineSolvimonCustomerPaymentAcceptors } from '@solvimon/solvimon-web/components/customer-payment-acceptors';
import { defineSolvimonSubscriptionPaymentAcceptors } from '@solvimon/solvimon-web/components/subscription-payment-acceptors';
import { defineSolvimonPaymentMethodsManagement } from '@solvimon/solvimon-web/screens/payment-methods-management';

declare const portalObject: CustomerPortalUrl;
declare const payInvoicePortalUrl: PayInvoicePortalUrl;
declare const invoicePortalUrl: InvoicePortalUrl;

/* The types a host writes against resolve to something real, not `any`. */
export const environment: Environment = 'TEST';
export const branding: SolvimonBranding = { colors: { primary: '#0066cc' } };
/* An emblem needs only its URL, and the branding the API returns can be passed on as it is. */
export const emblemOnly: SolvimonBranding = { emblem: { public_url: 'https://cdn.example/e.png' } };
declare const fromApi: PlatformBranding;
export const passedOn: SolvimonBranding = fromApi;
/* The API returns null for an unset colour or emblem URL. */
export const withNulls: SolvimonBranding = {
    colors: { primary: null, secondary: '#004499' },
    emblem: { public_url: null },
};
export const messages: IntlMessages = { 'invoices_list.title': 'Bills' };
export const country: CountryCode = 'NL';
export const amount: Amount = { quantity: '1000', currency: 'EUR' };
export const anyPortal: PortalUrl = portalObject;
export const log: LogEntry = {
    schemaVersion: 1,
    level: 'warn',
    code: 'TRANSLATION_LOAD_FAILED',
    message: 'a message',
    timestamp: '2026-01-01T00:00:00.000Z',
    reference: 'SV-7F3K2A9Q',
};

// @ts-expect-error - only the Solvimon environments are accepted
export const notAnEnvironment: Environment = 'PRODUCTION';
// @ts-expect-error - DEV and BETA are internal, and are stripped from the published build
export const notAPublishedEnvironment: Environment = 'DEV';
// @ts-expect-error - only ISO 3166-1 alpha-2 codes are accepted
export const notACountry: CountryCode = 'Netherlands';
export const brandingColour: SolvimonBranding = {
    // @ts-expect-error - brand colours are strings
    colors: { primary: 0x0066cc },
};

/* Everything the registry can mount has a subpath a consumer can import, and each entry exports one
   define function, which takes an optional tag name. */
export const defineInvoicesList = defineSolvimonInvoicesList;
export const defineInvoiceHeader = defineSolvimonInvoiceHeader;
export const definePaymentMethodsManagement = defineSolvimonPaymentMethodsManagement;
defineSolvimonInvoicesList();
defineSolvimonInvoicesList('acme-invoices-list');

/* `experimentalFeatures` names a real union rather than accepting anything. */
export const features: ExperimentalFeature[] = ['express-checkout'];
// @ts-expect-error - not an experimental feature the SDK knows about
export const notAFeature: ExperimentalFeature[] = ['teleportation'];
export const componentIds: string[] = getRegisteredComponentIds();

const core = createSolvimonCore({ environment, locale: 'en-US', branding, messages });

defineSolvimonCustomerPaymentAcceptors();
defineSolvimonSubscriptionPaymentAcceptors('acme-subscription-payment-acceptors');

core.createComponent('customer-payment-acceptors', {
    container: '#acceptors',
    portalObject,
    configuration: { management: 'read-only', maxItems: 5 },
    on: {
        'solvimon-payment-acceptor-changed': ({ detail }) => {
            const operation: 'created' | 'updated' | 'archived' = detail.operation;
            return operation;
        },
    },
});

core.createComponent('subscription-payment-acceptors', {
    container: '#subscription-acceptors',
    portalObject,
    configuration: { subscriptionId: 'ppsu_1' },
    on: {
        'solvimon-subscription-payment-acceptors-changed': ({ detail }) => {
            const assignment: PaymentAcceptorAssignment = detail.assignment;
            return assignment;
        },
    },
});

// @ts-expect-error - assignment requires the subscription ID
core.createComponent('subscription-payment-acceptors', {
    container: '#subscription-acceptors',
    portalObject,
});
export const emptyAssignment: PaymentAcceptorAssignment = {
    mode: 'selected',
    // @ts-expect-error - a fixed assignment contains at least one ID
    paymentAcceptorIds: [],
};

// @ts-expect-error - a core needs the environment its portal objects belong to
createSolvimonCore({ locale: 'en-US' });
// @ts-expect-error - and so cannot be created without any configuration
createSolvimonCore();

/* Documented usage compiles. */
export const listInstance = core.createComponent('invoices-list', {
    container: '#invoices',
    portalObject,
    configuration: { showPayButton: false, pagination: { batchSize: 20 } },
});

/* A screen with no configuration of its own. */
export const overviewInstance = core.createScreen('customer-overview', {
    container: '#overview',
    portalObject,
});

/* A mount returns an instance whose unmount can be destructured. */
export const { unmount } = core.createScreen('customer-overview', {
    container: '#overview',
    portalObject,
});

// @ts-expect-error A mount returns an instance, not a function to call.
overviewInstance();

/* A PAY_INVOICE or INVOICE portal_url names its own invoice; a CUSTOMER one needs to be told which to pay. */
core.createScreen('pay-invoice', { container: '#pay', portalObject: payInvoicePortalUrl });
core.createScreen('pay-invoice', { container: '#pay', portalObject: invoicePortalUrl });
core.createScreen('pay-invoice', {
    container: '#pay',
    portalObject,
    configuration: { invoiceId: 'invo_1' },
});
// @ts-expect-error - a CUSTOMER portal_url requires the invoice ID
core.createScreen('pay-invoice', { container: '#pay', portalObject });

/* Every option a configuration leaves out keeps its default, so a partial object is valid. */
export const partialInstance = core.createComponent('invoices-list', {
    container: '#invoices',
    portalObject,
    configuration: { pagination: { enabled: false } },
});

core.createComponent('invoices-list', {
    container: '#invoices',
    portalObject,
    // @ts-expect-error - showPayButtn is a typo for showPayButton
    configuration: { showPayButtn: true },
});

core.createComponent('invoices-list', {
    container: '#invoices',
    portalObject,
    // @ts-expect-error - batchSze is a typo for batchSize
    configuration: { pagination: { batchSze: 20 } },
});

core.createComponent('billing-information', {
    container: '#billing',
    portalObject,
    // @ts-expect-error - showEditButtn is a typo for showEditButton
    configuration: { showEditButtn: false },
});

core.createComponent('customer-payment-methods', {
    container: '#payment-methods',
    portalObject,
    // @ts-expect-error - maxItems counts items, so it is a number
    configuration: { maxItems: 'three' },
});

core.createComponent('subscriptions-list', {
    container: '#subscriptions',
    portalObject,
    // @ts-expect-error - the subscriptions list has no maxItems
    configuration: { maxItems: 3 },
});

core.createComponent('invoice', {
    container: '#invoice',
    portalObject,
    // @ts-expect-error - an invoice id is a string
    configuration: { invoiceId: 42 },
});

/* What an element shows is a show* option; the old enable* names are gone. */
core.createComponent('invoice', {
    container: '#invoice',
    portalObject,
    configuration: { invoiceId: 'inv_1', showDownloadButton: false, showPaymentAttempts: false },
});
core.createComponent('invoice', {
    container: '#invoice',
    portalObject,
    // @ts-expect-error - renamed to showCustomerBillingInformation
    configuration: { invoiceId: 'inv_1', enableCustomerBillingInformation: false },
});

/* The customer overview configures its payment methods block under paymentMethods. */
core.createScreen('customer-overview', {
    container: '#overview',
    portalObject,
    configuration: { paymentMethods: { maxItems: 2, showAddButton: false } },
});
core.createScreen('customer-overview', {
    container: '#overview',
    portalObject,
    // @ts-expect-error - maxItems belongs under paymentMethods
    configuration: { maxItems: 2 },
});

core.createComponent('invoices-list', {
    container: '#invoices',
    // @ts-expect-error - a portal object is more than a customer id
    portalObject: { customer_id: 'cus_1' },
});

// @ts-expect-error - there is no component under this id
core.createComponent('not-a-component', { container: '#x', portalObject });

/* The per-id configuration maps stay usable on their own. */
export const listOptions: ComponentConfigurationById['invoices-list'] = { showViewButton: true };
export const checkoutOptions: ScreenConfigurationById['checkout'] = { countryCode: 'NL' };

export const listTypo: ComponentConfigurationById['invoices-list'] = {
    // @ts-expect-error - showPayButtn is a typo for showPayButton
    showPayButtn: true,
};

/* Each action's own detail type comes from the core subpath, and narrows the union. */
export const payInvoice = (
    detail: ActionRequestDetail,
): ActionRequestDetailPayInvoice | undefined =>
    detail.action === 'pay-invoice' ? detail : undefined;

/* A solvimon-error listener reads what failed, where, and the reference support finds it by. */
export const describeError = (event: SolvimonErrorEvent): string =>
    `${event.detail.componentName}: ${event.detail.code} (${event.detail.reference}) ${event.detail.error.message}`;

/* The SDK's events are in the element and document event maps, so listeners know their detail. */
declare const someContainer: HTMLElement;
someContainer.addEventListener('solvimon-error', (event) => {
    const failed: string = event.detail.componentName;
    void failed;
    // @ts-expect-error - the detail of solvimon-error has no such field
    void event.detail.unknownField;
});
someContainer.addEventListener('solvimon-payment-succeeded', (event) => {
    event.preventDefault();
    const subscriptionId: string | undefined = event.detail.subscriptionId;
    const paidIn: string = event.detail.componentName;
    void subscriptionId;
    void paidIn;
});

/* The core adds the on listeners before the element is in the page; each knows its event's detail. */
export const mountWithListeners = (portalObject: never) =>
    createSolvimonCore({ environment: 'TEST' }).createScreen('checkout', {
        container: '#checkout',
        portalObject,
        on: {
            'solvimon-payment-succeeded': (event) => {
                event.preventDefault();
                void event.detail.subscriptionId;
            },
            'solvimon-payment-method-added': (event) => void event.detail.componentName,
        },
    });
document.addEventListener('solvimon-invoice-created', (event) => {
    const invoiceId: string = event.detail.invoiceId;
    void invoiceId;
});
document.addEventListener('solvimon-action-request', (event) => {
    if (event.detail.action === 'pay-invoice') {
        const invoiceId: string = event.detail.data.invoiceId;
        void invoiceId;
    }
});

/* The payment method form saves a method by default, and pays an invoice in payment mode. */
core.createComponent('payment-method-form', {
    container: '#form',
    portalObject,
    configuration: { mode: 'setup', countryCode: 'NL' },
});
core.createComponent('payment-method-form', {
    container: '#form',
    portalObject,
    configuration: {
        mode: 'payment',
        invoiceId: 'inv_1',
        amount: { currency: 'EUR', quantity: '10.00' },
    },
});
core.createComponent('payment-method-form', {
    container: '#form',
    portalObject,
    // @ts-expect-error - payment mode needs the invoice it pays
    configuration: { mode: 'payment', amount: { currency: 'EUR', quantity: '10.00' } },
});

/* Subscription management opens on the pricing the customer came to change. */
core.createScreen('subscription-management', {
    container: '#manage',
    portalObject,
    configuration: { subscriptionId: 'ppsu_1', currentPricingId: 'pri_1' },
});
