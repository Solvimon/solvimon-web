/**
 * Solvimon Core – define and mount components/screens in a container
 *
 * Use createSolvimonCore to configure shared settings once and mount screens or components
 * into your own container without using web components directly.
 */

export { createSolvimonCore } from './configuration';
// A host that mounts two SDK bundles catches this to tell a tag clash from any other mount failure.
export { SolvimonTagConflictError } from './tagConflict';
export { getRegisteredScreenIds, getRegisteredComponentIds } from './registry';
// Pure checks of a portal_url's scope, for a host deciding what to route to or offer.
export {
    ACTION_REQUEST_REQUIREMENTS,
    getAllowedSubscriptionStatuses,
    getPortalScopeEditableFields,
    getPortalScopeGrant,
    getPortalUrlScope,
    isPaymentContextAllowed,
    isPortalScopeOperationAllowed,
    isPortalScopeRequirementMet,
} from '@/scopes';
export type {
    PortalScopeEditableResource,
    PortalScopeOperation,
    PortalScopePolicy,
    PortalScopeRequest,
    PortalScopeRequirement,
    PortalScopeResource,
} from '@/scopes';
export type {
    CustomerPortalScope,
    InvoicePortalScope,
    PayInvoicePortalUrl,
} from '@solvimon/solvimon-types';
export type {
    CoreConfiguration,
    ComponentConfigurationById,
    ScreenConfigurationById,
    ComponentMountConfiguration,
    ScreenMountConfiguration,
    SolvimonMountConfig,
    SolvimonMountInstance,
    SolvimonMountResult,
    RegisteredScreenId,
    RegisteredComponentId,
} from './types';
export type {
    ActionRequestDetail,
    ActionRequestDetailAddPaymentMethod,
    ActionRequestDetailEditBillingInformation,
    ActionRequestDetailManageSubscription,
    ActionRequestDetailPayInvoice,
    ActionRequestDetailViewAllPaymentMethods,
    ActionRequestDetailViewCustomerOverview,
    ActionRequestDetailViewAllSubscriptions,
    ActionRequestDetailViewInvoice,
    ActionRequestDetailViewSubscriptionDetails,
    ActionRequestEvent,
} from './action-request.types';
export type {
    Amount,
    CheckoutPagePortalUrl,
    CheckoutPagePortalUrlPayload,
    CountryCode,
    CustomerPortalUrl,
    CustomerPortalUrlPayload,
    PlatformBranding,
    PortalUrl,
} from '@solvimon/solvimon-types';
export type { IntlMessages, Environment } from '@/public/types';
export type { SolvimonBranding } from '@/types/branding';
export type {
    SolvimonErrorDetail,
    SolvimonEventListeners,
    SolvimonPaymentMethodAddedDetail,
    SolvimonPaymentAcceptorChangedDetail,
    SolvimonSubscriptionPaymentAcceptorsChangedDetail,
    SolvimonInvoiceCreatedDetail,
    SolvimonPaymentSucceededDetail,
    SolvimonPaymentSucceededEvent,
    SolvimonErrorEvent,
    SolvimonEventMap,
} from '@/public/core/events.types';
export type {
    PaymentAcceptorAssignment,
    PaymentAcceptorsConfiguration,
    SubscriptionPaymentAcceptorsConfiguration,
} from '@/public/types/paymentAcceptors';
export type { ExperimentalFeature } from '@/components/providers/ExperimentalFeatureProvider/ExperimentalFeatureProvider.lib';

export type {
    LogEntry,
    LogLevel,
    LogSink,
    ErrorCode,
    WarnCode,
} from '@/components/providers/LoggerProvider/LoggerProvider.types';
